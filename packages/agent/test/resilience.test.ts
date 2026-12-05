import assert from 'node:assert/strict';
import test from 'node:test';
import { CircuitOpenError, withResilience } from '../src/search/resilience.js';

const result = [{ title: 'Rice', snippet: 'Example', url: 'https://example.com/rice' }];

test('returns a successful provider response without waiting', async () => {
  const calls: string[] = [];
  const delays: number[] = [];
  const provider = withResilience({
    async search(query) { calls.push(query); return result; },
  }, {
    maxAttempts: 3, baseDelayMs: 10, failureThreshold: 2, cooldownMs: 100,
    sleep: async (ms) => { delays.push(ms); }, now: () => 0,
  });

  assert.deepEqual(await provider.search('rice'), result);
  assert.deepEqual(calls, ['rice']);
  assert.deepEqual(delays, []);
});

test('retries failures with exponential backoff before returning success', async () => {
  let calls = 0;
  const delays: number[] = [];
  const provider = withResilience({
    async search() {
      if (++calls < 3) throw new Error('temporary');
      return result;
    },
  }, {
    maxAttempts: 3, baseDelayMs: 10, failureThreshold: 2, cooldownMs: 100,
    sleep: async (ms) => { delays.push(ms); }, now: () => 0,
  });

  assert.deepEqual(await provider.search('rice'), result);
  assert.equal(calls, 3);
  assert.deepEqual(delays, [10, 20]);
});

test('opens after consecutive exhausted calls and rejects until cooldown passes', async () => {
  let calls = 0;
  let time = 0;
  let available = false;
  const delays: number[] = [];
  const provider = withResilience({
    async search() {
      calls++;
      if (!available) throw new Error('unavailable');
      return result;
    },
  }, {
    maxAttempts: 2, baseDelayMs: 10, failureThreshold: 2, cooldownMs: 100,
    sleep: async (ms) => { delays.push(ms); }, now: () => time,
  });

  await assert.rejects(provider.search('rice'), /unavailable/);
  await assert.rejects(provider.search('rice'), /unavailable/);
  assert.equal(calls, 4);
  await assert.rejects(provider.search('rice'), CircuitOpenError);
  time = 99;
  await assert.rejects(provider.search('rice'), CircuitOpenError);
  assert.equal(calls, 4);
  assert.deepEqual(delays, [10, 10]);

  time = 100;
  available = true;
  assert.deepEqual(await provider.search('rice'), result);
  assert.deepEqual(await provider.search('rice'), result);
  assert.equal(calls, 6);
});

test('a successful call resets the consecutive failure count', async () => {
  let calls = 0;
  const outcomes = [false, true, false, true];
  const provider = withResilience({
    async search() {
      if (!outcomes[calls++]) throw new Error('unavailable');
      return result;
    },
  }, {
    maxAttempts: 1, baseDelayMs: 10, failureThreshold: 2, cooldownMs: 100,
    sleep: async () => {}, now: () => 0,
  });

  await assert.rejects(provider.search('rice'), /unavailable/);
  assert.deepEqual(await provider.search('rice'), result);
  await assert.rejects(provider.search('rice'), /unavailable/);
  assert.deepEqual(await provider.search('rice'), result);
  assert.equal(calls, 4);
});

test('allows only one probe during half-open recovery', async () => {
  let calls = 0;
  let time = 0;
  let resolveProbe!: (value: typeof result) => void;
  const probe = new Promise<typeof result>((resolve) => { resolveProbe = resolve; });
  const provider = withResilience({
    async search() {
      if (++calls === 1) throw new Error('unavailable');
      return probe;
    },
  }, {
    maxAttempts: 1, baseDelayMs: 10, failureThreshold: 1, cooldownMs: 100,
    sleep: async () => {}, now: () => time,
  });

  await assert.rejects(provider.search('rice'), /unavailable/);
  time = 100;
  const recovering = provider.search('rice');
  await assert.rejects(provider.search('tomato'), CircuitOpenError);
  assert.equal(calls, 2);
  resolveProbe(result);
  assert.deepEqual(await recovering, result);
  assert.deepEqual(await provider.search('tomato'), result);
  assert.equal(calls, 3);
});

test('failed half-open probe reopens the circuit for a new cooldown', async () => {
  let calls = 0;
  let time = 0;
  const provider = withResilience({
    async search() { calls++; throw new Error('unavailable'); },
  }, {
    maxAttempts: 1, baseDelayMs: 10, failureThreshold: 1, cooldownMs: 100,
    sleep: async () => {}, now: () => time,
  });

  await assert.rejects(provider.search('rice'), /unavailable/);
  time = 100;
  await assert.rejects(provider.search('rice'), /unavailable/);
  time = 199;
  await assert.rejects(provider.search('rice'), CircuitOpenError);
  assert.equal(calls, 2);
  time = 200;
  await assert.rejects(provider.search('rice'), /unavailable/);
  assert.equal(calls, 3);
});

test('an earlier in-flight success does not close a circuit opened by another call', async () => {
  let resolveEarlier!: (value: typeof result) => void;
  const earlier = new Promise<typeof result>((resolve) => { resolveEarlier = resolve; });
  let calls = 0;
  const provider = withResilience({
    async search(query) {
      calls++;
      if (query === 'slow') return earlier;
      throw new Error('unavailable');
    },
  }, {
    maxAttempts: 1, baseDelayMs: 10, failureThreshold: 1, cooldownMs: 100,
    sleep: async () => {}, now: () => 0,
  });

  const pending = provider.search('slow');
  await assert.rejects(provider.search('fails'), /unavailable/);
  resolveEarlier(result);
  assert.deepEqual(await pending, result);
  await assert.rejects(provider.search('rejected'), CircuitOpenError);
  assert.equal(calls, 2);
});
