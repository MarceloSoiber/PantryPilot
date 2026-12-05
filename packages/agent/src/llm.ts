import { z } from 'zod';

interface LmStudioLlmOptions {
  baseUrl: string;
  model: string;
  fetchImplementation?: typeof fetch;
  timeoutMs?: number;
}

interface PromptInput { system: string; prompt: string }

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

/** Local OpenAI-compatible chat client; never logs prompts or model output. */
export function createLmStudioLlmClient({
  baseUrl,
  model,
  fetchImplementation = globalThis.fetch,
  timeoutMs = 120_000,
}: LmStudioLlmOptions) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new RangeError('timeoutMs must be positive');
  const endpoint = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

  async function complete({ system, prompt }: PromptInput, schema?: z.ZodType): Promise<string> {
    const response = await fetchImplementation(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
        stream: false,
        ...(schema ? { response_format: { type: 'json_schema', json_schema: {
          name: 'grade_result', strict: true, schema: z.toJSONSchema(schema),
        } } } : {}),
      }),
    });
    if (!response.ok) throw new Error(`LM Studio chat request failed: ${response.status}`);
    const payload = completionSchema.safeParse(await response.json());
    if (!payload.success || !payload.data.choices[0]) throw new Error('Invalid LM Studio chat response');
    return payload.data.choices[0].message.content;
  }

  return {
    generateText(input: PromptInput): Promise<string> { return complete(input); },
    async generateObject({ schema, ...input }: PromptInput & { schema: z.ZodType }): Promise<unknown> {
      const content = await complete(input, schema);
      let parsed: unknown;
      try { parsed = JSON.parse(content); } catch { throw new Error('Invalid structured model response'); }
      const result = schema.safeParse(parsed);
      if (!result.success) throw new Error('Invalid structured model response');
      return result.data;
    },
  };
}
