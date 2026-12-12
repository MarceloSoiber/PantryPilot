import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { createLmStudioLlmClient } from '../src/llm.js';
import { buildGraph } from '@pantry-pilot/agent/graph';
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { LLMResult } from '@langchain/core/outputs';

const gradeSchema = z.object({ sufficient: z.boolean(), missingAspects: z.array(z.string()) });
const prompt = { system: 'system instruction', prompt: 'question and evidence' };
const completion = (content: string) => Response.json({ choices: [{ message: { content } }] });

test('local client sends chat messages and validates text response', async () => {
  let request: Request | undefined;
  const client = createLmStudioLlmClient({ baseUrl: 'http://localhost:1234/v1/', model: 'local-model',
    async fetchImplementation(input, init) { request = new Request(input, init); return completion('Resposta.'); },
  });
  assert.equal(await client.generateText(prompt), 'Resposta.');
  assert.equal(request?.url, 'http://localhost:1234/v1/chat/completions');
  assert.deepEqual(await request?.json(), {
    model: 'local-model', messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.prompt }], stream: false,
  });
  assert.ok(request?.signal);
});

test('structured output sends JSON schema and validates model response', async () => {
  let body: Record<string, unknown> = {};
  const client = createLmStudioLlmClient({ baseUrl: 'http://localhost/v1', model: 'model',
    async fetchImplementation(_input, init) { body = JSON.parse(String(init?.body)) as Record<string, unknown>; return completion('{"sufficient":false,"missingAspects":["tempo"]}'); },
  });
  assert.deepEqual(await client.generateObject({ ...prompt, schema: gradeSchema }), { sufficient: false, missingAspects: ['tempo'] });
  const format = body.response_format as { type: string; json_schema: { schema: { properties: object } } };
  assert.equal(format.type, 'json_schema');
  assert.ok('sufficient' in format.json_schema.schema.properties);
});

test('rejects unsuccessful, malformed or invalid model responses', async () => {
  for (const response of [
    () => new Response('', { status: 503 }),
    () => Response.json({ choices: [] }),
    () => completion('not JSON'),
    () => completion('{"sufficient":"yes","missingAspects":[]}'),
  ]) {
    const client = createLmStudioLlmClient({ baseUrl: 'http://localhost/v1', model: 'model', async fetchImplementation() { return response(); } });
    await assert.rejects(client.generateObject({ ...prompt, schema: gradeSchema }));
  }
});

test('uses a bounded timeout for model calls', async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', (ms: number) => { assert.equal(ms, 200); return controller.signal; });
  const client = createLmStudioLlmClient({ baseUrl: 'http://localhost/v1', model: 'model', timeoutMs: 200,
    async fetchImplementation(_input, init) {
      assert.equal(init?.signal, controller.signal);
      return new Promise<Response>((_resolve, reject) => {
        if (init?.signal?.aborted) return reject(init.signal.reason);
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    },
  });
  const request = client.generateText(prompt);
  controller.abort(new Error('timeout'));
  await assert.rejects(request, /timeout/);
});

test('graph callbacks receive model usage and node metadata without prompt or output content', async () => {
  const events: { runId: string; metadata?: Record<string, unknown>; messages: unknown }[] = [];
  const endings: { runId: string; result: LLMResult }[] = [];
  class Collector extends BaseCallbackHandler {
    name = 'collector';
    async handleChatModelStart(_llm: unknown, messages: unknown, runId: string, _parent?: string, _extra?: Record<string, unknown>, _tags?: string[], metadata?: Record<string, unknown>) {
      events.push({ runId, metadata, messages });
    }
    async handleLLMEnd(result: LLMResult, runId: string) { endings.push({ result, runId }); }
  }
  const client = createLmStudioLlmClient({ baseUrl: 'http://localhost/v1', model: 'model-a',
    async fetchImplementation() { return Response.json({ model: 'model-a', choices: [{ message: { content: 'Resposta confidencial' } }], usage: { prompt_tokens: 12, completion_tokens: 5 } }); },
  });
  const graph = buildGraph({
    retrieve: async () => ({ documents: [] }),
    grade: async () => { await client.generateText({ system: 'Segredo sistema', prompt: 'Segredo usuário' }); return { sufficient: true, missingAspects: [] }; },
    webSearch: async () => {}, answer: async () => ({ answer: 'ok' }), maxWebSearches: 0,
  });
  await graph.invoke({ question: 'pergunta' }, { callbacks: [new Collector()] });
  assert.equal(events.length, 1);
  assert.equal(events[0]?.metadata?.langgraph_node, 'grade');
  assert.equal(events[0]?.metadata?.ls_model_name, 'model-a');
  assert.equal(endings[0]?.runId, events[0]?.runId);
  assert.deepEqual((endings[0]?.result.generations[0]?.[0] as { message?: { usage_metadata?: unknown } }).message?.usage_metadata,
    { input_tokens: 12, output_tokens: 5, total_tokens: 17 });
  assert.doesNotMatch(JSON.stringify([events, endings]), /Segredo|Resposta confidencial/);
});

test('missing or invalid usage does not alter a successful response', async () => {
  for (const usage of [undefined, { prompt_tokens: -1, completion_tokens: 1, total_tokens: 0 }]) {
    const client = createLmStudioLlmClient({ baseUrl: 'http://localhost/v1', model: 'model',
      async fetchImplementation() { return Response.json({ choices: [{ message: { content: 'ok' } }], usage }); },
    });
    assert.equal(await client.generateText(prompt), 'ok');
  }
});
