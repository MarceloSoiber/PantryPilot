import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeTracing } from '../src/tracing.js';

test('tracing stays disabled when either Langfuse key is missing', () => {
  assert.equal(initializeTracing({}), undefined);
  assert.equal(initializeTracing({ LANGFUSE_PUBLIC_KEY: 'public' }), undefined);
  assert.equal(initializeTracing({ LANGFUSE_SECRET_KEY: 'secret', LANGFUSE_PUBLIC_KEY: '  ' }), undefined);
});

test('enabled tracing creates a fresh callback for each execution', async () => {
  const tracing = initializeTracing({ LANGFUSE_PUBLIC_KEY: 'test-public', LANGFUSE_SECRET_KEY: 'test-secret', LANGFUSE_BASE_URL: 'http://127.0.0.1:1' });
  assert.ok(tracing);
  const first = tracing.createCallbacks();
  const second = tracing.createCallbacks();
  assert.ok(first);
  assert.ok(second);
  assert.notEqual(first[0], second[0]);
  await tracing.shutdown();
});
