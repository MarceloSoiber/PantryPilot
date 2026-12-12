import assert from 'node:assert/strict';
import test from 'node:test';
import { InMemoryTransport, LATEST_PROTOCOL_VERSION, type JSONRPCMessage } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createMcpServer, type GetGraph, type CreateCallbacks } from '../src/index.js';
import { buildGraph } from '@pantry-pilot/agent/graph';
import { createDemoNodes } from '@pantry-pilot/agent/demo';

async function connect(getGraph: GetGraph, createCallbacks?: CreateCallbacks) {
  const server = createMcpServer(getGraph, createCallbacks);
  const [client, serverTransport] = InMemoryTransport.createLinkedPair();
  const pending = new Map<number, (message: JSONRPCMessage) => void>();
  let nextId = 0;
  client.onmessage = (message) => {
    if ('id' in message && typeof message.id === 'number') pending.get(message.id)?.(message);
  };
  await client.start();
  const handle = serveStdio(() => server, { transport: serverTransport });
  const request = async (method: string, params: Record<string, unknown> = {}) => {
    const id = ++nextId;
    const response = new Promise<JSONRPCMessage>((resolve) => pending.set(id, resolve));
    await client.send({ jsonrpc: '2.0', id, method, params });
    try { return await response; } finally { pending.delete(id); }
  };
  await request('initialize', { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'test-client', version: '1' } });
  await client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return { request, close: async () => { await client.close(); await handle.close(); } };
}

test('lists one culinary tool and returns the injected graph answer', async () => {
  let question = '';
  const session = await connect(() => ({ async invoke(input) { question = input.question; return { finalAnswer: 'Resposta com fonte.' }; } }));
  try {
    const listing = await session.request('tools/list');
    assert.ok('result' in listing);
    const tools = (listing.result as { tools: Array<{ name: string; description: string }> }).tools;
    assert.equal(tools.length, 1);
    assert.equal(tools[0]?.name, 'perguntar');
    assert.match(tools[0]?.description ?? '', /culinárias/);
    assert.match(tools[0]?.description ?? '', /alérgenos/);
    const response = await session.request('tools/call', { name: 'perguntar', arguments: { question: '  Como usar arroz?  ' } });
    assert.ok('result' in response);
    assert.deepEqual(response.result, { content: [{ type: 'text', text: 'Resposta com fonte.' }] });
    assert.equal(question, 'Como usar arroz?');
  } finally { await session.close(); }
});

test('rejects invalid input before invoking the graph', async () => {
  let called = false;
  const session = await connect(() => { called = true; throw new Error('unexpected'); });
  try {
    for (const args of [{ question: ' ' }, { question: 'x'.repeat(4001) }, { question: 'ok', extra: true }]) {
      const response = await session.request('tools/call', { name: 'perguntar', arguments: args });
      assert.ok('error' in response || ('result' in response && (response.result as { isError?: boolean }).isError));
    }
    assert.equal(called, false);
  } finally { await session.close(); }
});

test('hides graph errors and rejects empty graph output', async () => {
  for (const getGraph of [
    () => ({ async invoke() { throw new Error('private-secret'); } }),
    () => ({ async invoke() { return { finalAnswer: '' }; } }),
    () => { throw new Error('private-secret'); },
    async () => { throw new Error('private-secret'); },
  ]) {
    const session = await connect(getGraph);
    try {
      const response = await session.request('tools/call', { name: 'perguntar', arguments: { question: 'arroz' } });
      assert.ok('result' in response);
      assert.equal((response.result as { isError?: boolean }).isError, true);
      assert.doesNotMatch(JSON.stringify(response), /private-secret/);
    } finally { await session.close(); }
  }
});

test('runs the actual offline demo graph through MCP', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network unavailable'); });
  const graph = buildGraph(createDemoNodes());
  const session = await connect(() => graph);
  try {
    const response = await session.request('tools/call', { name: 'perguntar', arguments: { question: 'Como preparar arroz?' } });
    assert.ok('result' in response);
    const result = response.result as { isError?: boolean; content: Array<{ text: string }> };
    assert.notEqual(result.isError, true);
    assert.match(result.content[0]?.text ?? '', /Modo demonstração/);
    assert.match(result.content[0]?.text ?? '', /evidência disponível é insuficiente/);
  } finally { await session.close(); }
});


test('creates separate callbacks for each tool execution', async () => {
  const received: unknown[] = [];
  const created: unknown[] = [];
  const session = await connect(
    () => ({ async invoke(_input, options) { received.push(options?.callbacks); return { finalAnswer: 'ok' }; } }),
    () => { const callbacks: [] = []; created.push(callbacks); return callbacks; },
  );
  try {
    for (let i = 0; i < 2; i++) {
      const response = await session.request('tools/call', { name: 'perguntar', arguments: { question: 'arroz' } });
      assert.ok('result' in response);
    }
    assert.equal(created.length, 2);
    assert.notEqual(created[0], created[1]);
    assert.equal(received[0], created[0]);
    assert.equal(received[1], created[1]);
  } finally { await session.close(); }
});
