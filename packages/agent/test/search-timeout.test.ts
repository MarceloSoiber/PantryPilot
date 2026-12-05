import assert from 'node:assert/strict';
import test from 'node:test';
import { makeSerperProvider } from '../src/search/serper.js';
import { makeGoogleCustomSearchProvider } from '../src/search/google-custom-search.js';
import type { FetchFunction } from '../src/search/types.js';

test('both search providers abort a stalled fetch using a ten second timeout', async (t) => {
  for (const makeProvider of [
    (fetchFn: FetchFunction) => makeSerperProvider('key', fetchFn),
    (fetchFn: FetchFunction) => makeGoogleCustomSearchProvider('key', 'cx', fetchFn),
  ]) {
    const controller = new AbortController();
    const timeout = t.mock.method(AbortSignal, 'timeout', (milliseconds: number) => {
      assert.equal(milliseconds, 10_000);
      return controller.signal;
    });
    const fetchFn: FetchFunction = async (_input, init) => {
      assert.equal(init?.signal, controller.signal);
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    };
    const request = makeProvider(fetchFn).search('rice');
    controller.abort(new Error('test timeout'));
    await assert.rejects(request, /test timeout/);
    assert.equal(timeout.mock.callCount(), 1);
    timeout.mock.restore();
  }
});
