import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { createRetrieveSimilar, type CorpusDocumentsTable, type WebDocumentsTable } from './db/retrieve-similar.js';
import { createLmStudioEmbeddingClient } from './embeddings.js';
import { buildGraph } from './graph.js';
import { createLmStudioLlmClient } from './llm.js';
import { createAnswerNode } from './nodes/answer.js';
import { createGradeNode } from './nodes/grade.js';
import { createRetrieveNode } from './nodes/retrieve.js';

export interface LocalGraphOptions {
  database: PgDatabase<PgQueryResultHKT>;
  corpusDocuments: CorpusDocumentsTable;
  webDocuments: WebDocumentsTable;
  environment?: NodeJS.ProcessEnv;
}

/** Compose the local corpus and LM Studio without owning the database connection. */
export function createLocalGraph({
  database, corpusDocuments, webDocuments, environment = process.env,
}: LocalGraphOptions) {
  const baseUrl = environment.LM_STUDIO_BASE_URL ?? 'http://localhost:1234/v1';
  const embeddingClient = createLmStudioEmbeddingClient({
    baseUrl,
    model: environment.LM_STUDIO_EMBEDDING_MODEL ?? 'text-embedding-embeddinggemma-300m-qat',
  });
  const llmClient = createLmStudioLlmClient({
    baseUrl,
    model: environment.LM_STUDIO_CHAT_MODEL ?? 'local-model',
  });
  return buildGraph({
    retrieve: createRetrieveNode({
      embeddingClient,
      searchSimilar: createRetrieveSimilar({ database, corpusDocuments, webDocuments }),
    }),
    grade: createGradeNode({ llmClient }),
    answer: createAnswerNode({ llmClient }),
    // External web sources remain disabled until their policy is approved.
    webSearch: async () => {},
    maxWebSearches: 0,
  });
}

/** Share one compiled graph per composition; failed construction can be retried. */
export function createLocalGraphGetter(options: LocalGraphOptions): () => ReturnType<typeof createLocalGraph> {
  let graph: ReturnType<typeof createLocalGraph> | undefined;
  return () => graph ??= createLocalGraph(options);
}
