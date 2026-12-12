import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import type { GraphLike } from '../src/routes/chat.js';
import { createDemoGraph } from '../src/agent.js';

const database = { check: async () => undefined };

test('chat streams a complete offline demo graph without accessing the network', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected network'); });
  const app = buildApp(database, { getChatGraph: () => createDemoGraph() });
  try {
    const response = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Como preparar arroz?' } });
    assert.equal(response.statusCode, 200);
    assert.doesNotMatch(response.body, /event: error/);
    const events = response.body.trim().split('\n\n').map((frame) => JSON.parse(frame.split('\n')[1]!.slice(6)));
    assert.deepEqual(events.map((event) => event.node), ['retrieve', 'grade', 'webSearch', 'retrieve', 'grade', 'webSearch', 'retrieve', 'grade', 'answer']);
    assert.match(events.at(-1).answer, /Modo demonstração/);
    assert.match(events.at(-1).answer, /evidência disponível é insuficiente/);
  } finally {
    await app.close();
  }
});

test('chat streams completed nodes with only public fields and safe SSE framing', async () => {
  let received: unknown;
  const graph: GraphLike = { async *stream(input, options) {
    received = { input, options };
    yield { retrieve: { documents: [{ title: 'Recipe\n\nevent: injected', content: 'private', sourceUrl: 'https://example.com' }], secret: 'hidden' } };
    yield { grade: { sufficient: true, missingAspects: [], iterations: 1 } };
    yield { webSearch: { secret: 'hidden' } };
    yield { answer: { answer: 'Resposta formatada', raw: 'hidden' } };
  } };
  const app = buildApp(database, { getChatGraph: () => graph });
  const response = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: '  O que cozinhar?  ' } });
  assert.equal(response.statusCode, 200);
  assert.match(response.headers['content-type'] ?? '', /^text\/event-stream/);
  assert.equal(response.headers['cache-control'], 'no-cache, no-transform');
  assert.equal(response.headers.connection, 'keep-alive');
  const frames = response.body.trim().split('\n\n');
  assert.equal(frames.length, 4);
  const events = frames.map((frame) => {
    const [event, data] = frame.split('\n');
    assert.equal(event, 'event: node');
    return JSON.parse(data!.slice('data: '.length));
  });
  assert.deepEqual(events.map((event) => event.node), ['retrieve', 'grade', 'webSearch', 'answer']);
  assert.equal(events[0].documents[0].title, 'Recipe\n\nevent: injected');
  assert.doesNotMatch(response.body, /private|hidden/);
  assert.deepEqual(received, { input: { question: 'O que cozinhar?' }, options: { streamMode: 'updates' } });
  await app.close();
});

test('chat validates requests and reports an unavailable graph before opening SSE', async () => {
  const app = buildApp(database);
  for (const payload of [{ question: ' ' }, { question: 'x'.repeat(4001) }, { question: 'ok', extra: true }]) {
    assert.equal((await app.inject({ method: 'POST', url: '/api/chat', payload })).statusCode, 400);
  }
  const response = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.json(), {
    type: 'about:blank', title: 'Service Unavailable', status: 503,
    detail: 'O serviço está temporariamente indisponível.',
  });
  await app.close();
});

test('chat emits a generic error and closes when the graph fails midstream', async () => {
  const app = buildApp(database, { getChatGraph: () => ({ async *stream() {
    yield { grade: { sufficient: false, missingAspects: [] } };
    throw new Error('sensitive internal detail');
  } }) });
  const response = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
  assert.match(response.body, /event: error\ndata: \{"error":"Chat execution failed"\}/);
  assert.doesNotMatch(response.body, /sensitive internal detail/);
  await app.close();
});

test('invalid node updates fail closed instead of exposing arbitrary state', async () => {
  const app = buildApp(database, { getChatGraph: () => ({ async *stream() { yield { other: { secret: 'hidden' } }; } }) });
  const response = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
  assert.match(response.body, /event: error/);
  assert.doesNotMatch(response.body, /hidden/);
  await app.close();
});

test('initializes lazily after input validation, hides initialization errors and retries', async () => {
  let calls = 0;
  const app = buildApp(database, { getChatGraph: async () => {
    calls++;
    if (calls === 1) throw new Error('private initialization detail');
    return { async *stream() { yield { answer: { answer: 'Resposta pronta' } }; } };
  } });
  try {
    await app.ready();
    assert.equal(calls, 0);
    assert.equal((await app.inject({ method: 'POST', url: '/api/chat', payload: { question: ' ' } })).statusCode, 400);
    assert.equal(calls, 0);
    const failed = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
    assert.equal(failed.statusCode, 503);
    assert.doesNotMatch(failed.headers['content-type'] ?? '', /text\/event-stream/);
    assert.doesNotMatch(failed.body, /private initialization detail/);
    const retried = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
    assert.equal(retried.statusCode, 200);
    assert.match(retried.body, /Resposta pronta/);
    assert.equal(calls, 2);
  } finally {
    await app.close();
  }
});


test('creates separate callbacks for each chat execution', async () => {
  const received: unknown[] = [];
  const created: unknown[] = [];
  const app = buildApp(database, {
    getChatGraph: () => ({ async *stream(_input, options) {
      received.push(options.callbacks);
      yield { answer: { answer: 'ok' } };
    } }),
    createCallbacks: () => { const callbacks: [] = []; created.push(callbacks); return callbacks; },
  });
  try {
    for (let i = 0; i < 2; i++) {
      assert.equal((await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } })).statusCode, 200);
    }
    assert.equal(created.length, 2);
    assert.notEqual(created[0], created[1]);
    assert.equal(received[0], created[0]);
    assert.equal(received[1], created[1]);
  } finally { await app.close(); }
});
