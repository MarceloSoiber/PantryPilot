import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { createLmStudioLlmClient } from '../src/llm.js';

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
      return new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true }));
    },
  });
  const request = client.generateText(prompt);
  controller.abort(new Error('timeout'));
  await assert.rejects(request, /timeout/);
});
