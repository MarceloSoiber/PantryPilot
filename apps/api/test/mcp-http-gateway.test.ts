import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';

test('MCP gateway handles stateless requests from the web origin without network access', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected network request'); });
  const seen: string[] = [];
  const getGraph = () => ({ async invoke({ question }: { question: string }) {
    seen.push(question);
    return { finalAnswer: 'Resposta culinária com fonte.' };
  } });
  const app = buildApp({ async check() {} }, { getMcpGraph: getGraph });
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
    await rpc(1, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    const listing = await rpc(2, 'tools/list');
    assert.deepEqual(listing.tools.map(({ name }: { name: string }) => name), ['perguntar']);
    const result = await rpc(3, 'tools/call', { name: 'perguntar', arguments: { question: 'Como usar arroz?' } });
    assert.deepEqual(result.content, [{ type: 'text', text: 'Resposta culinária com fonte.' }]);
    assert.deepEqual(seen, ['Como usar arroz?']);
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
