import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { buildGraph } from '@pantry-pilot/agent/graph';
import { createDemoNodes } from '@pantry-pilot/agent/demo';
import { createRetrieveSimilar } from '@pantry-pilot/agent/db/retrieve-similar';
import { createRetrieveNode } from '@pantry-pilot/agent/nodes/retrieve';
import { createGradeNode } from '@pantry-pilot/agent/nodes/grade';
import { createAnswerNode } from '@pantry-pilot/agent/nodes/answer';
import { corpusDocuments, webDocuments } from './db/schema.js';
import { createLmStudioEmbeddingClient } from './seed/embeddings.js';
import { createLmStudioLlmClient } from './llm.js';

export function createDemoGraph() {
  return buildGraph(createDemoNodes());
}

export function createLocalGraph(pool: Pool, environment: NodeJS.ProcessEnv = process.env) {
  const baseUrl = environment.LM_STUDIO_BASE_URL ?? 'http://localhost:1234/v1';
  const embeddingClient = createLmStudioEmbeddingClient({
    baseUrl,
    model: environment.LM_STUDIO_EMBEDDING_MODEL ?? 'text-embedding-embeddinggemma-300m-qat',
  });
  const llmClient = createLmStudioLlmClient({
    baseUrl,
    model: environment.LM_STUDIO_CHAT_MODEL ?? 'local-model',
  });
  const database = drizzle({ client: pool });
  return buildGraph({
    retrieve: createRetrieveNode({
      embeddingClient,
      searchSimilar: createRetrieveSimilar({ database, corpusDocuments, webDocuments }),
    }),
    grade: createGradeNode({ llmClient }),
    answer: createAnswerNode({ llmClient }),
    // No external source policy has been approved. Do not fetch or persist web pages.
    webSearch: async () => {},
    maxWebSearches: 0,
  });
}
