import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoWebDependencies } from '../src/search/demo-web.js';
import { createWebSearchNode, type WebPageToStore } from '../src/nodes/web-search.js';

test('demo search matches culinary terms without regard to case or accents', async () => {
  const { searchProvider, fetchPageText } = createDemoWebDependencies();
  for (const [query, suffix] of [
    ['Como preparar GRÃO-DE-BICO?', 'grao-de-bico'],
    ['Tenho ARROZ para cozinhar', 'arroz'],
    ['O que fazer com TOMATE?', 'tomate'],
  ]) {
    const results = await searchProvider.search(query!);
    assert.equal(results.length, 1);
    assert.equal(results[0]?.url, `https://demo.example.test/${suffix}`);
    assert.match(await fetchPageText(results[0]!.url), /Dado sintético de demonstração/);
  }
});

test('demo search uses a generic example when no query matches', async () => {
  const { searchProvider, fetchPageText } = createDemoWebDependencies();
  const [result] = await searchProvider.search('Como preparo abobrinha?');
  assert.equal(result?.url, 'https://demo.example.test/geral');
  assert.match(await fetchPageText(result!.url), /não há informação específica/);
});

test('demo page fetch rejects unknown URLs and neither dependency uses the network', async () => {
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = async () => { networkCalls++; throw new Error('network used'); };
  try {
    const { searchProvider, fetchPageText } = createDemoWebDependencies();
    const [result] = await searchProvider.search('rice');
    await fetchPageText(result!.url);
    await assert.rejects(fetchPageText('https://example.com/unknown'), /Unknown demo page URL/);
    assert.equal(networkCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('demo fixtures run through the web fallback and generate embeddings', async () => {
  const pages: WebPageToStore[] = [];
  const node = createWebSearchNode({
    ...createDemoWebDependencies(),
    embeddingClient: { async embed(texts) { return texts.map(() => [0.5]); } },
    webDocumentStore: {
      async refreshIfUnchanged() { return false; },
      async replacePage(page) { pages.push(page); },
    },
    webSourcePolicy: { allows: () => true },
    createId: () => 'demo-chunk',
  });
  for (const question of ['arroz', 'grão-de-bico', 'tomate', 'abobrinha']) {
    await node({ question, missingAspects: [] });
  }
  assert.deepEqual(pages.map(({ sourceUrl }) => sourceUrl), [
    'https://demo.example.test/arroz',
    'https://demo.example.test/grao-de-bico',
    'https://demo.example.test/tomate',
    'https://demo.example.test/geral',
  ]);
  for (const page of pages) {
    assert.deepEqual(page.documents[0]?.embedding, [0.5]);
    assert.match(page.documents[0]?.content ?? '', /Dado sintético/);
  }
});
