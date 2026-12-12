import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGraph } from '@pantry-pilot/agent/graph';
import { createLmStudioLlmClient } from '@pantry-pilot/agent/llm';
import { buildApp } from '../src/app.js';
import { createLlmMetrics } from '../src/metrics.js';
import { createTokenBudget } from '../src/token-budget.js';

test('chat budget uses the same reported usage as metrics and rejects before opening SSE', async () => {
  const budget = createTokenBudget(10);
  const metrics = createLlmMetrics({}, () => {}, budget);
  const usages = [undefined, { prompt_tokens: 6, completion_tokens: 3 }, { prompt_tokens: 0, completion_tokens: 1 }];
  let calls = 0;
  const client = createLmStudioLlmClient({
    baseUrl: 'http://localhost/v1', model: 'test-model',
    async fetchImplementation() {
      return Response.json({ choices: [{ message: { content: 'ok' } }], usage: usages[calls++] });
    },
  });
  const graph = buildGraph({
    retrieve: async () => ({ documents: [] }),
    grade: async () => { await client.generateText({ system: 'system', prompt: 'question' }); return { sufficient: true, missingAspects: [] }; },
    answer: async () => ({ answer: 'ok' }), webSearch: async () => {}, maxWebSearches: 0,
  });
  let graphAccesses = 0;
  const app = buildApp({ check: async () => {} }, {
    tokenBudget: budget,
    createCallbacks: () => [metrics.createCallback()],
    getChatGraph: () => { graphAccesses++; return graph; },
  });
  try {
    const request = () => app.inject({ method: 'POST', url: '/api/chat', payload: { question: 'Olá' } });
    assert.equal((await request()).statusCode, 200); // Missing usage is not estimated.
    assert.equal((await request()).statusCode, 200); // 9 of 10 tokens, counted once.
    assert.equal(budget.isExceeded(), false);
    assert.equal((await request()).statusCode, 200); // The last reported token reaches the limit.
    assert.equal(budget.isExceeded(), true);
    const denied = await request();
    assert.equal(denied.statusCode, 429);
    assert.match(denied.headers['content-type'] ?? '', /^application\/problem\+json/);
    assert.doesNotMatch(denied.headers['content-type'] ?? '', /text\/event-stream/);
    assert.equal(graphAccesses, 3);
    assert.equal(calls, 3);
    const output = await metrics.registry.metrics();
    assert.match(output, /llm_tokens_total\{node="grade",model="test-model",kind="input"\} 6/);
    assert.match(output, /llm_tokens_total\{node="grade",model="test-model",kind="output"\} 4/);
  } finally {
    await app.close();
  }
});
