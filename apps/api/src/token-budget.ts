const millisecondsPerDay = 86_400_000;

/** A process-local admission threshold, based only on reported token usage. */
export function createTokenBudget(limit: number, now: () => number = Date.now) {
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new RangeError('Token budget must be a positive safe integer');
  }

  let day: number | undefined;
  let used = 0;

  function refreshDay() {
    const currentDay = Math.floor(now() / millisecondsPerDay);
    if (!Number.isSafeInteger(currentDay)) throw new RangeError('Invalid budget clock');
    if (currentDay !== day) {
      day = currentDay;
      used = 0;
    }
  }

  return {
    record(tokens: number): void {
      if (!Number.isSafeInteger(tokens) || tokens < 0) throw new RangeError('Token usage must be a nonnegative safe integer');
      refreshDay();
      // Saturation keeps the threshold exceeded even if aggregate usage exceeds safe precision.
      used = Math.min(Number.MAX_SAFE_INTEGER, used + tokens);
    },
    isExceeded(): boolean {
      refreshDay();
      return used >= limit;
    },
  };
}
