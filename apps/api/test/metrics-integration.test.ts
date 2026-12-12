import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGraph } from '@pantry-pilot/agent/graph';
import { createLmStudioLlmClient } from '@pantry-pilot/agent/llm';
import { createLlmMetrics } from '../src/metrics.js';

test('graph propagates measured LM Studio usage to its metrics callback', async () => {
  const metrics = createLlmMetrics({}, () => {});
  const client = createLmStudioLlmClient({
    baseUrl: 'http://localhost/v1', model: 'test-model',
    async fetchImplementation() {
      return Response.json({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 17, completion_tokens: 6 } });
    },
  });
  const graph = buildGraph({
    retrieve: async () => ({ documents: [] }),
    grade: async () => { await client.generateText({ system: 'system', prompt: 'question' }); return { sufficient: true, missingAspects: [] }; },
    answer: async () => ({ answer: 'ok' }), webSearch: async () => {}, maxWebSearches: 0,
  });
  await graph.invoke({ question: 'test' }, { callbacks: [metrics.createCallback()] });
  const output = await metrics.registry.metrics();
  assert.match(output, /llm_tokens_total\{node="grade",model="test-model",kind="input"\} 17/);
  assert.match(output, /llm_tokens_total\{node="grade",model="test-model",kind="output"\} 6/);
});
