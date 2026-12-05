import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { mcpHttpPlugin } from '../src/http.js';

const headers = { host: 'localhost:3100', accept: 'application/json, text/event-stream', 'content-type': 'application/json', 'mcp-protocol-version': '2025-03-26' };
const payload = (id: number, method: string, params: object = {}) => ({ jsonrpc: '2.0', id, method, params });
function result(body: string) {
  const data = body.startsWith('event:') ? body.split('\n').find((line) => line.startsWith('data:'))?.slice(5).trim() : body;
  return JSON.parse(data ?? '');
}

test('stateless HTTP exposes one tool and invokes injected graph', async () => {
  let calls = 0;
  const app = Fastify();
  await app.register(mcpHttpPlugin, { prefix: '/api/mcp', getGraph: () => ({ async invoke({ question }) {
    calls++; return { finalAnswer: `Resposta: ${question}` };
  } }) });
  try {
    const init = await app.inject({ method: 'POST', url: '/api/mcp', headers, payload: payload(1, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } }) });
    assert.equal(init.statusCode, 200);
    assert.equal(init.headers['mcp-session-id'], undefined);
    const listing = await app.inject({ method: 'POST', url: '/api/mcp', headers, payload: payload(2, 'tools/list') });
    assert.deepEqual(result(listing.body).result.tools.map((tool: { name: string }) => tool.name), ['perguntar']);
    const response = await app.inject({ method: 'POST', url: '/api/mcp', headers, payload: payload(3, 'tools/call', { name: 'perguntar', arguments: { question: ' arroz ' } }) });
    assert.equal(result(response.body).result.content[0].text, 'Resposta: arroz');
    assert.equal(calls, 1);
    for (const method of ['GET', 'DELETE'] as const) {
      assert.equal((await app.inject({ method, url: '/api/mcp', headers: { host: 'localhost:3100' } })).statusCode, 405);
    }
  } finally { await app.close(); }
});

test('rejects untrusted hosts and origins and allows the Angular development proxy', async () => {
  const app = Fastify();
  await app.register(mcpHttpPlugin, { prefix: '/api/mcp', getGraph: () => ({ async invoke() { return { finalAnswer: 'ok' }; } }) });
  try {
    for (const malicious of [
      { host: 'evil.example' },
      { host: 'localhost:3100', origin: 'https://evil.example' },
      { host: 'localhost.evil.example', origin: 'http://localhost:4200' },
    ]) {
      assert.equal((await app.inject({ method: 'POST', url: '/api/mcp', headers: { ...headers, ...malicious }, payload: payload(1, 'tools/list') })).statusCode, 403);
    }
    const proxy = await app.inject({ method: 'POST', url: '/api/mcp', headers: { ...headers, origin: 'http://localhost:4200' }, payload: payload(2, 'tools/list') });
    assert.equal(proxy.statusCode, 200);
    assert.equal(proxy.headers['access-control-allow-origin'], undefined);
  } finally { await app.close(); }
});

