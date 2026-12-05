import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnswerNode } from '../src/nodes/answer.js';
import { createGradeNode } from '../src/nodes/grade.js';
import { createRetrieveNode } from '../src/nodes/retrieve.js';
import { createWebSearchNode } from '../src/nodes/web-search.js';

test('node integration can answer from corpus when web search fails', async () => {
  const question = 'Como servir grão-de-bico?';
  const corpus = [{
    title: 'Grão-de-bico', content: 'Grão-de-bico cozido pode ser servido com tomate.',
    sourceName: 'Corpus', sourceUrl: 'https://example.com/grao',
  }];
  const retrieve = createRetrieveNode({
    embeddingClient: { async embed() { return [[1]]; } },
    async searchSimilar() { return corpus; },
  });
  const grade = createGradeNode({
    llmClient: { async generateObject() { return { sufficient: false, missingAspects: ['acompanhamentos'] }; } },
  });
  let searches = 0;
  const web = createWebSearchNode({
    searchProvider: { async search() { searches++; throw new Error('search unavailable'); } },
    embeddingClient: { async embed() { throw new Error('unexpected embedding'); } },
    webDocumentStore: {
      async refreshIfUnchanged() { throw new Error('unexpected refresh'); },
      async replacePage() { throw new Error('unexpected persistence'); },
    },
    webSourcePolicy: { allows: () => true },
  });
  let prompt = '';
  const answer = createAnswerNode({
    llmClient: { async generateText(input) { prompt = input.prompt; return 'Sirva o grão-de-bico com tomate.'; } },
  });

  const initial = await retrieve({ question });
  const assessment = await grade({ question, documents: initial.documents });
  await web({ question, missingAspects: assessment.missingAspects });
  const afterWeb = await retrieve({ question });
  const result = await answer({ question, documents: afterWeb.documents, sufficient: assessment.sufficient });

  assert.equal(searches, 1);
  assert.deepEqual(afterWeb.documents, corpus);
  assert.match(prompt, /Grão-de-bico cozido pode ser servido com tomate/);
  assert.match(result.answer, /Sirva o grão-de-bico com tomate/);
  assert.match(result.answer, /evidência disponível é insuficiente/);
  assert.match(result.answer, /https:\/\/example\.com\/grao/);
});
