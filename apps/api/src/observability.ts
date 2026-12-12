import { createLlmMetrics } from './metrics.js';
import { initializeTracing } from './tracing.js';
import { createTokenBudget } from './token-budget.js';

/** A separate registry and tracing provider belong to each process. */
export function initializeObservability() {
  const tracing = initializeTracing();
  const rawLimit = process.env.DAILY_TOKEN_BUDGET ?? '100000';
  if (!/^[1-9]\d*$/.test(rawLimit)) throw new RangeError('DAILY_TOKEN_BUDGET must be a positive integer');
  const tokenBudget = createTokenBudget(Number(rawLimit));
  const metrics = createLlmMetrics({}, console.warn, tokenBudget);
  return {
    registry: metrics.registry,
    tokenBudget,
    createCallbacks: () => [...(tracing?.createCallbacks() ?? []), metrics.createCallback()],
    shutdown: async () => { await tracing?.shutdown(); },
  };
}
