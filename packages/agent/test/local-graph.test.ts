import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocalGraphGetter, type LocalGraphOptions } from '../src/local-graph.js';

function options(): LocalGraphOptions {
  // Composition does not query the database until the graph is invoked.
  return {
    database: {} as LocalGraphOptions['database'],
    corpusDocuments: {} as LocalGraphOptions['corpusDocuments'],
    webDocuments: {} as LocalGraphOptions['webDocuments'],
    environment: {},
  };
}

test('memoizes each composition independently without connecting to external services', (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected network request'); });
  const first = createLocalGraphGetter(options());
  const second = createLocalGraphGetter(options());
  assert.equal(first(), first());
  assert.notEqual(first(), second());
});

test('retries initialization if graph construction fails', () => {
  let failures = 0;
  const dependencies = options();
  Object.defineProperty(dependencies, 'environment', {
    get() {
      if (failures++ === 0) throw new Error('temporarily unavailable');
      return {};
    },
  });
  const getGraph = createLocalGraphGetter(dependencies);
  assert.throws(getGraph, /temporarily unavailable/);
  const graph = getGraph();
  assert.equal(graph, getGraph());
  assert.equal(failures, 2);
});
