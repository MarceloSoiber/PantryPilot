import type { SearchProvider } from './types.js';

export class CircuitOpenError extends Error {
  constructor() {
    super('Search circuit is open');
    this.name = 'CircuitOpenError';
  }
}

export interface ResilienceOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  failureThreshold?: number;
  cooldownMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
  now?: () => number;
}

export function withResilience(provider: SearchProvider, options: ResilienceOptions = {}): SearchProvider {
  const {
    maxAttempts = 3,
    baseDelayMs = 250,
    failureThreshold = 3,
    cooldownMs = 30_000,
    sleep = (milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)),
    now = () => Date.now(),
  } = options;
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10
    || !Number.isSafeInteger(failureThreshold) || failureThreshold < 1
    || !Number.isSafeInteger(baseDelayMs) || baseDelayMs < 0 || baseDelayMs > 60_000
    || !Number.isSafeInteger(cooldownMs) || cooldownMs < 0) {
    throw new RangeError('Invalid search resilience options');
  }

  let failures = 0;
  let openedAt: number | undefined;
  let probing = false;
  let generation = 0;

  return {
    async search(query) {
      let probe = false;
      if (openedAt !== undefined) {
        if (now() - openedAt < cooldownMs || probing) throw new CircuitOpenError();
        probing = true;
        probe = true;
      }
      const startedGeneration = generation;
      try {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          try {
            const result = await provider.search(query);
            if (startedGeneration === generation) {
              failures = 0;
              if (probe) { openedAt = undefined; generation++; }
            }
            return result;
          } catch (error) {
            if (attempt === maxAttempts - 1) throw error;
            await sleep(baseDelayMs * 2 ** attempt);
          }
        }
        throw new Error('Search attempts exhausted');
      } catch (error) {
        if (startedGeneration === generation) {
          failures++;
          if (probe || failures >= failureThreshold) {
            openedAt = now();
            generation++;
          }
        }
        throw error;
      } finally {
        if (probe) probing = false;
      }
    },
  };
}
