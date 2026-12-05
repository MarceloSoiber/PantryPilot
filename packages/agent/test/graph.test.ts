import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGraph } from '../src/graph.js';
import { createAnswerNode } from '../src/nodes/answer.js';
import { createWebSearchNode } from '../src/nodes/web-search.js';

const corpus = [{ title: 'Grão-de-bico', content: 'Sirva com tomate.', sourceUrl: 'https://example.com/grao' }];

test('graph ends with corpus answer after repeated web search failures', async () => {
  let searches = 0;
  const graph = buildGraph({
    async retrieve() { return { documents: corpus }; },
    async grade() { return { sufficient: false, missingAspects: ['acompanhamento'] }; },
    webSearch: createWebSearchNode({
      searchProvider: { async search() { searches++; throw new Error('unavailable'); } },
      embeddingClient: { async embed() { throw new Error('unexpected embedding'); } },
      webDocumentStore: {
        async refreshIfUnchanged() { throw new Error('unexpected refresh'); },
        async replacePage() { throw new Error('unexpected write'); },
      },
      webSourcePolicy: { allows: () => true },
    }),
    answer: createAnswerNode({ llmClient: { async generateText() { return 'Sirva o grão-de-bico com tomate.'; } } }),
  });
  const result = await graph.invoke({ question: 'Como servir grão-de-bico?' });
  assert.equal(searches, 2);
  assert.equal(result.iterations, 2);
  assert.match(result.finalAnswer, /Sirva o grão-de-bico com tomate/);
  assert.match(result.finalAnswer, /evidência disponível é insuficiente/);
  assert.match(result.finalAnswer, /https:\/\/example.com\/grao/);
});

test('sufficient evidence goes directly to answer without web search', async () => {
  let searches = 0;
  const graph = buildGraph({
    async retrieve() { return { documents: corpus }; },
    async grade() { return { sufficient: true, missingAspects: [] }; },
    async webSearch() { searches++; },
    async answer() { return { answer: 'Resposta' }; },
  });
  const events = [];
  for await (const event of await graph.stream({ question: 'Pergunta' }, { streamMode: 'updates' })) events.push(event);
  assert.deepEqual(events.map((event) => Object.keys(event)[0]), ['retrieve', 'grade', 'answer']);
  assert.equal(searches, 0);
});

test('retains previous corpus documents when later retrieval yields none', async () => {
  let count = 0;
  const graph = buildGraph({
    async retrieve() { return { documents: count++ ? [] : corpus }; },
    async grade() { return { sufficient: false, missingAspects: ['detalhes'] }; },
    async webSearch() {},
    async answer({ documents }) { return { answer: documents[0]?.content ?? '' }; },
    maxWebSearches: 1,
  });
  assert.equal((await graph.invoke({ question: 'Pergunta' })).finalAnswer, 'Sirva com tomate.');
});
