import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';

const database = { check: async () => undefined };
const graph = { async *stream() { yield { answer: { answer: 'ok' } }; }, async invoke() { return { finalAnswer: 'ok' }; } };

test('limits chat before streaming, preserves Retry-After and never limits health', async () => {
  const max = process.env.RATE_LIMIT_MAX;
  const window = process.env.RATE_LIMIT_WINDOW;
  process.env.RATE_LIMIT_MAX = '1';
  process.env.RATE_LIMIT_WINDOW = '60000';
  const app = buildApp(database, { getChatGraph: () => graph });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await app.inject({ method: 'GET', url: '/api/health' })).statusCode, 200);
    const first = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
    assert.equal(first.statusCode, 200);
    const blocked = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
    assert.equal(blocked.statusCode, 429);
    assert.match(blocked.headers['content-type'] ?? '', /^application\/problem\+json/);
    assert.ok(Number(blocked.headers['retry-after']) > 0);
    assert.equal(blocked.json().status, 429);
    assert.doesNotMatch(blocked.body, /event: node/);
    assert.equal((await app.inject({ method: 'GET', url: '/api/health' })).statusCode, 200);
  } finally {
    await app.close();
    if (max === undefined) delete process.env.RATE_LIMIT_MAX; else process.env.RATE_LIMIT_MAX = max;
    if (window === undefined) delete process.env.RATE_LIMIT_WINDOW; else process.env.RATE_LIMIT_WINDOW = window;
  }
});

test('gateway MCP shares the global limit with chat', async () => {
  const original = process.env.RATE_LIMIT_MAX;
  process.env.RATE_LIMIT_MAX = '1';
  const app = buildApp(database, { getChatGraph: () => graph, getMcpGraph: () => graph });
  try {
    const mcp = await app.inject({ method: 'GET', url: '/api/mcp', headers: { host: 'localhost' } });
    assert.equal(mcp.statusCode, 405);
    const blocked = await app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
    assert.equal(blocked.statusCode, 429);
  } finally {
    await app.close();
    if (original === undefined) delete process.env.RATE_LIMIT_MAX; else process.env.RATE_LIMIT_MAX = original;
  }
});

test('permits requests again after the configured window expires', async () => {
  const max = process.env.RATE_LIMIT_MAX;
  const window = process.env.RATE_LIMIT_WINDOW;
  process.env.RATE_LIMIT_MAX = '1';
  process.env.RATE_LIMIT_WINDOW = '25';
  const app = buildApp(database, { getChatGraph: () => graph });
  try {
    const request = { method: 'POST' as const, url: '/api/chat', payload: { question: 'Olá' } };
    assert.equal((await app.inject(request)).statusCode, 200);
    assert.equal((await app.inject(request)).statusCode, 429);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal((await app.inject(request)).statusCode, 200);
  } finally {
    await app.close();
    if (max === undefined) delete process.env.RATE_LIMIT_MAX; else process.env.RATE_LIMIT_MAX = max;
    if (window === undefined) delete process.env.RATE_LIMIT_WINDOW; else process.env.RATE_LIMIT_WINDOW = window;
  }
});

test('reads environment per instance and rejects invalid configuration', async () => {
  const max = process.env.RATE_LIMIT_MAX;
  const window = process.env.RATE_LIMIT_WINDOW;
  try {
    process.env.RATE_LIMIT_MAX = '2';
    process.env.RATE_LIMIT_WINDOW = '60000';
    const first = buildApp(database, { getChatGraph: () => graph });
    process.env.RATE_LIMIT_MAX = '1';
    const second = buildApp(database, { getChatGraph: () => graph });
    try {
      const request = { method: 'POST' as const, url: '/api/chat', payload: { question: 'Olá' } };
      assert.equal((await first.inject(request)).statusCode, 200);
      assert.equal((await first.inject(request)).statusCode, 200);
      assert.equal((await second.inject(request)).statusCode, 200);
      assert.equal((await second.inject(request)).statusCode, 429);
    } finally { await first.close(); await second.close(); }
    for (const invalid of ['0', '-1', '1.5', ' ', '9007199254740992']) {
      process.env.RATE_LIMIT_MAX = invalid;
      assert.throws(() => buildApp(database), /RATE_LIMIT_MAX/);
    }
    process.env.RATE_LIMIT_MAX = '1';
    process.env.RATE_LIMIT_WINDOW = '0';
    assert.throws(() => buildApp(database), /RATE_LIMIT_WINDOW/);
  } finally {
    if (max === undefined) delete process.env.RATE_LIMIT_MAX; else process.env.RATE_LIMIT_MAX = max;
    if (window === undefined) delete process.env.RATE_LIMIT_WINDOW; else process.env.RATE_LIMIT_WINDOW = window;
  }
});
