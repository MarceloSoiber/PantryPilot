import { z } from 'zod';
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ensureConfig, getCallbackManagerForConfig } from '@langchain/core/runnables';
import type { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';

interface LmStudioLlmOptions {
  baseUrl: string;
  model: string;
  fetchImplementation?: typeof fetch;
  timeoutMs?: number;
}

interface PromptInput { system: string; prompt: string }

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  model: z.unknown().optional(),
  usage: z.unknown().optional(),
});

const usageSchema = z.object({
  prompt_tokens: z.number().int().nonnegative(),
  completion_tokens: z.number().int().nonnegative(),
  total_tokens: z.number().int().nonnegative().optional(),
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
    let run: CallbackManagerForLLMRun | undefined;
    try {
      const config = ensureConfig();
      const manager = (await getCallbackManagerForConfig(config))?.copy();
      if (manager) {
        manager.addMetadata({ ls_model_name: model });
        [run] = await manager.handleChatModelStart(
          { lc: 1, type: 'not_implemented', id: ['pantry-pilot', 'LmStudio'] },
          [[new SystemMessage(''), new HumanMessage('')]],
          undefined, undefined, undefined, undefined, undefined, 'LmStudio',
        );
      }
    } catch { /* Observability is optional and must never prevent inference. */ }

    try {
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
      const content = payload.data.choices[0].message.content;
      const usage = usageSchema.safeParse(payload.data.usage);
      try {
        const message = new AIMessage({
          content: '',
          ...(usage.success ? { usage_metadata: {
            input_tokens: usage.data.prompt_tokens,
            output_tokens: usage.data.completion_tokens,
            total_tokens: usage.data.total_tokens ?? usage.data.prompt_tokens + usage.data.completion_tokens,
          } } : {}),
        });
        const generation = { text: '', message };
        await run?.handleLLMEnd({ generations: [[generation]], llmOutput: {
          ...(typeof payload.data.model === 'string' ? { model: payload.data.model } : {}),
        } });
      } catch { /* Ignore failures in telemetry handlers. */ }
      return content;
    } catch (error) {
      try { await run?.handleLLMError(error); } catch { /* Preserve the original inference error. */ }
      throw error;
    }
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
