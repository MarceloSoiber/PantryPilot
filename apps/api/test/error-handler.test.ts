import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { CircuitOpenError } from '@pantry-pilot/agent/search/resilience';
import { problemDetailsSchema } from '@pantry-pilot/contracts';
import { buildApp } from '../src/app.js';

test('central error handler returns safe problem details for validation, open circuits and unexpected errors', async () => {
  const app = buildApp({ check: async () => undefined });
  app.get('/test-invalid', async () => z.object({ count: z.number() }).parse({ count: 'private-input' }));
  app.get('/test-circuit', async () => { throw new CircuitOpenError(); });
  app.get('/test-unexpected', async () => { throw new Error('private secret and stack'); });

  try {
    for (const [url, status] of [
      ['/test-invalid', 400],
      ['/test-circuit', 503],
      ['/test-unexpected', 500],
    ] as const) {
      const response = await app.inject({ method: 'GET', url });
      assert.equal(response.statusCode, status);
      assert.match(response.headers['content-type'] ?? '', /^application\/problem\+json(?:;|$)/);
      const problem = problemDetailsSchema.parse(response.json());
      assert.equal(problem.status, status);
      assert.doesNotMatch(response.body, /private|secret|stack/i);
    }
  } finally {
    await app.close();
  }
});

test('malformed JSON receives a 400 problem response', async () => {
  const app = buildApp({ check: async () => undefined });
  try {
    const response = await app.inject({
      method: 'POST', url: '/api/chat', headers: { 'content-type': 'application/json' }, payload: '{',
    });
    assert.equal(response.statusCode, 400);
    assert.match(response.headers['content-type'] ?? '', /^application\/problem\+json(?:;|$)/);
    assert.equal(problemDetailsSchema.parse(response.json()).status, 400);
  } finally {
    await app.close();
  }
});
