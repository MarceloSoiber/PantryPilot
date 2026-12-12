import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { createMcpServer, startStdio } from '@pantry-pilot/mcp-server';
import { createDemoGraph, createLocalGraphGetter } from './agent.js';
import { initializeObservability } from './observability.js';

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });
const tracing = initializeObservability();
const demo = process.env.DEMO_MODE === 'true';
if (!demo && !process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured');

const pool = demo ? undefined : new Pool({ connectionString: process.env.DATABASE_URL });
const getGraph = pool ? createLocalGraphGetter(pool) : (() => {
  const graph = createDemoGraph();
  return () => graph;
})();
const server = createMcpServer(getGraph, tracing?.createCallbacks);

process.stdin.once('end', () => { void Promise.all([pool?.end(), tracing?.shutdown()]); });
await startStdio(server);
