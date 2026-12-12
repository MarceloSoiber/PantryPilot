import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Serialized } from '@langchain/core/load/serializable';
import type { LLMResult } from '@langchain/core/outputs';
import { createLlmMetrics } from '../src/metrics.js';

const llm = {} as Serialized;
function result(input: unknown, output: unknown): LLMResult {
  return { generations: [[{ text: '', message: { usage_metadata: { input_tokens: input, output_tokens: output } } }]] } as unknown as LLMResult;
}

test('uses real reported tokens, associates concurrent calls and calculates configured cost', async () => {
  const metrics = createLlmMetrics({ model_a: { input: 2, output: 4 } });
  const cb = metrics.createCallback();
  cb.handleChatModelStart(llm, [], 'a', undefined, undefined, undefined, { langgraph_node: 'grade', ls_model_name: 'model_a' });
  cb.handleChatModelStart(llm, [], 'b', undefined, undefined, undefined, { langgraph_node: 'answer', ls_model_name: 'model_a' });
  cb.handleLLMEnd(result(100, 50), 'b');
  cb.handleLLMEnd(result(20, 10), 'a');
  cb.handleLLMEnd(result(10, 10), 'a');
  const output = await metrics.registry.metrics();
  assert.match(output, /llm_tokens_total\{node="answer",model="model_a",kind="input"\} 100/);
  assert.match(output, /llm_tokens_total\{node="grade",model="model_a",kind="output"\} 10/);
  assert.match(output, /llm_cost_usd_total\{node="answer",model="model_a"\} 0\.0004/);
  assert.match(output, /llm_cost_usd_total\{node="grade",model="model_a"\} 0\.00008/);
});

test('missing or invalid usage is not estimated; an unknown price warns once and costs zero', async () => {
  const warnings: string[] = [];
  const metrics = createLlmMetrics({}, message => warnings.push(message));
  const cb = metrics.createCallback();
  cb.handleChatModelStart(llm, [], 'no-usage', undefined, undefined, undefined, { langgraph_node: 'answer', ls_model_name: 'local' });
  cb.handleLLMEnd({ generations: [[{ text: 'ok' }]], llmOutput: { tokenUsage: { totalTokens: 100 } } }, 'no-usage');
  cb.handleChatModelStart(llm, [], 'first', undefined, undefined, undefined, { langgraph_node: 'answer', ls_model_name: 'local' });
  cb.handleLLMEnd(result(12, 8), 'first');
  cb.handleChatModelStart(llm, [], 'second', undefined, undefined, undefined, { langgraph_node: 'answer', ls_model_name: 'local' });
  cb.handleLLMEnd(result(-1, NaN), 'second');
  const output = await metrics.registry.metrics();
  assert.match(output, /llm_tokens_total\{node="answer",model="local",kind="input"\} 12/);
  assert.match(output, /llm_cost_usd_total\{node="answer",model="local"\} 0/);
  assert.equal(warnings.length, 1);
});

test('failed or unmatched runs do not create counters and registries remain isolated', async () => {
  const first = createLlmMetrics();
  const second = createLlmMetrics();
  const cb = first.createCallback();
  cb.handleChatModelStart(llm, [], 'failed');
  cb.handleLLMError(new Error('failed'), 'failed');
  cb.handleLLMEnd(result(12, 8), 'failed');
  assert.doesNotMatch(await first.registry.metrics(), /llm_tokens_total\{/);
  assert.doesNotMatch(await second.registry.metrics(), /llm_tokens_total\{/);
});
