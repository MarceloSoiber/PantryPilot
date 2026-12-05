import 'dotenv/config';
import { createLmStudioEmbeddingClient } from '../src/seed/embeddings.js';
import { createWebSearchNode, fetchReadablePageText } from '../../../packages/agent/src/nodes/web-search.js';
import { createSearchProvider } from '../../../packages/agent/src/search/index.js';
import { createDemoWebDependencies } from '../../../packages/agent/src/search/demo-web.js';

const question = process.argv.slice(2).join(' ') || 'Como preparar arroz?';
const demo = process.env.DEMO_MODE === 'true';
const web = demo
  ? createDemoWebDependencies()
  : { searchProvider: createSearchProvider(), fetchPageText: fetchReadablePageText };

// This example never persists web content, including synthetic fixture data.
const node = createWebSearchNode({
  ...web,
  embeddingClient: createLmStudioEmbeddingClient({
    baseUrl: process.env.LM_STUDIO_BASE_URL ?? 'http://localhost:1234/v1',
    model: process.env.LM_STUDIO_EMBEDDING_MODEL ?? 'text-embedding-embeddinggemma-300m-qat',
  }),
  webSourcePolicy: { allows: () => true },
  webDocumentStore: {
    async refreshIfUnchanged() { return false; },
    async replacePage(page) {
      console.log(JSON.stringify({
        title: page.title,
        sourceUrl: page.sourceUrl,
        chunks: page.documents.map(({ content, embedding }) => ({ content, embeddingDimensions: embedding.length })),
      }, null, 2));
    },
  },
});

console.log(demo ? 'Busca de demonstração: conteúdo sintético.' : 'Busca real: dados não serão persistidos.');
await node({ question, missingAspects: [] });
