import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { Serialized } from '@langchain/core/load/serializable';
import type { BaseMessage } from '@langchain/core/messages';
import type { LLMResult } from '@langchain/core/outputs';
import { Counter, Registry } from 'prom-client';

/** USD per million tokens. Keep empty until a provider has an agreed, sourced price. */
export interface ModelPrice { input: number; output: number }
export type ModelPrices = Readonly<Record<string, ModelPrice>>;

function label(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value.trim() : 'unknown';
}

function tokenCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function usageFromResult(result: LLMResult): { input?: number; output?: number } | undefined {
  for (const row of result.generations) for (const generation of row) {
    if (!('message' in generation) || !generation.message || typeof generation.message !== 'object') continue;
    const message = generation.message as { usage_metadata?: { input_tokens?: unknown; output_tokens?: unknown } };
    const usage = message.usage_metadata;
    if (!usage || typeof usage !== 'object') continue;
    const input = tokenCount(usage.input_tokens);
    const output = tokenCount(usage.output_tokens);
    if (input !== undefined || output !== undefined) return { input, output };
  }
  return undefined;
}

/** Each process owns a registry; callbacks remain independent per graph execution. */
export function createLlmMetrics(prices: ModelPrices = {}, warn: (message: string) => void = console.warn, tokenBudget?: { record(tokens: number): void }) {
  const registry = new Registry();
  const tokens = new Counter({ name: 'llm_tokens_total', help: 'LLM tokens reported by the provider', labelNames: ['node', 'model', 'kind'] as const, registers: [registry] });
  const cost = new Counter({ name: 'llm_cost_usd_total', help: 'LLM cost in USD from configured prices', labelNames: ['node', 'model'] as const, registers: [registry] });
  const warned = new Set<string>();

  function createCallback() {
    return new class extends BaseCallbackHandler {
      name = 'pantrypilot_llm_metrics';
      private readonly runs = new Map<string, { node: string; model: string }>();

      handleChatModelStart(_llm: Serialized, _messages: BaseMessage[][], runId: string, _parentRunId?: string, _extraParams?: Record<string, unknown>, _tags?: string[], metadata?: Record<string, unknown>) {
        try { this.runs.set(runId, { node: label(metadata?.langgraph_node), model: label(metadata?.ls_model_name) }); } catch { /* metrics never break a response */ }
      }

      handleLLMError(_error: Error, runId: string) { this.runs.delete(runId); }

      handleLLMEnd(result: LLMResult, runId: string) {
        const run = this.runs.get(runId);
        this.runs.delete(runId);
        if (!run) return;
        try {
          const usage = usageFromResult(result);
          if (!usage) return;
          if (usage.input !== undefined) tokenBudget?.record(usage.input);
          if (usage.output !== undefined) tokenBudget?.record(usage.output);
          if (usage.input !== undefined) tokens.inc({ ...run, kind: 'input' }, usage.input);
          if (usage.output !== undefined) tokens.inc({ ...run, kind: 'output' }, usage.output);
          const price = Object.hasOwn(prices, run.model) ? prices[run.model] : undefined;
          if (!price || !Number.isFinite(price.input) || !Number.isFinite(price.output) || price.input < 0 || price.output < 0) {
            if (!warned.has(run.model)) { warned.add(run.model); warn(`LLM metrics: no valid price configured for model ${run.model}; cost is zero`); }
            cost.inc(run, 0);
            return;
          }
          if (usage.input !== undefined && usage.output !== undefined) {
            cost.inc(run, (usage.input * price.input + usage.output * price.output) / 1_000_000);
          }
        } catch { /* metrics never break a response */ }
      }
    }();
  }
  return { registry, createCallback };
}
