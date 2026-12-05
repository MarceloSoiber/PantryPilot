import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { buildGraph } from '@pantry-pilot/agent/graph';
import { createDemoNodes } from '@pantry-pilot/agent/demo';
import { createLocalGraphGetter as createAgentGraphGetter } from '@pantry-pilot/agent/local-graph';
import { corpusDocuments, webDocuments } from './db/schema.js';

export function createDemoGraph() {
  return buildGraph(createDemoNodes());
}

export function createLocalGraphGetter(pool: Pool, environment: NodeJS.ProcessEnv = process.env) {
  return createAgentGraphGetter({
    database: drizzle({ client: pool }), corpusDocuments, webDocuments, environment,
  });
}
