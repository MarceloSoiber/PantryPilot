import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';

test('MCP gateway handles stateless requests from the web origin without network access', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected network request'); });
  const seen: string[] = [];
  let initializations = 0;
  const graph = {
    async invoke({ question }: { question: string }) {
      seen.push(question);
      return { finalAnswer: 'Resposta culinária com fonte.' };
    },
    async *stream({ question }: { question: string }) {
      seen.push(question);
      yield { answer: { answer: 'Resposta culinária com fonte.' } };
    },
  };
  let initialized: typeof graph | undefined;
  const getGraph = () => {
    if (!initialized) { initializations++; initialized = graph; }
    return initialized;
  };
  const app = buildApp({ async check() {} }, { getChatGraph: getGraph, getMcpGraph: getGraph });
  const headers = {
    host: 'localhost:4200',
    origin: 'http://localhost:4200',
    accept: 'application/json, text/event-stream',
    'mcp-protocol-version': '2025-03-26',
  };
  async function rpc(id: number, method: string, params: Record<string, unknown> = {}) {
    const response = await app.inject({
      method: 'POST', url: '/api/mcp', headers,
      payload: { jsonrpc: '2.0', id, method, params },
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers['mcp-session-id'], undefined);
    const payload = response.headers['content-type']?.startsWith('text/event-stream')
      ? JSON.parse(response.body.split('\n').find((line) => line.startsWith('data: '))!.slice(6))
      : response.json();
    assert.equal(payload.id, id);
    assert.equal(payload.error, undefined);
    return payload.result;
  }
  try {
    await app.ready();
    assert.equal(initializations, 0);
    const chat = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'O que cozinhar?' } });
    assert.equal(chat.statusCode, 200);
    assert.match(chat.body, /Resposta culinária com fonte/);
    await rpc(1, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    const listing = await rpc(2, 'tools/list');
    assert.deepEqual(listing.tools.map(({ name }: { name: string }) => name), ['perguntar']);
    const result = await rpc(3, 'tools/call', { name: 'perguntar', arguments: { question: 'Como usar arroz?' } });
    assert.deepEqual(result.content, [{ type: 'text', text: 'Resposta culinária com fonte.' }]);
    assert.deepEqual(seen, ['O que cozinhar?', 'Como usar arroz?']);
    assert.equal(initializations, 1);
    for (const method of ['GET', 'DELETE'] as const) {
      const response = await app.inject({ method, url: '/api/mcp', headers });
      assert.equal(response.statusCode, 405);
    }
    const forbidden = await app.inject({
      method: 'POST', url: '/api/mcp', headers: { ...headers, origin: 'https://attacker.example' },
      payload: { jsonrpc: '2.0', id: 4, method: 'tools/list' },
    });
    assert.equal(forbidden.statusCode, 403);
  } finally {
    await app.close();
  }
});
