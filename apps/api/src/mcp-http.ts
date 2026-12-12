import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { Pool } from 'pg';
import { mcpHttpPlugin } from '@pantry-pilot/mcp-server';
import { createDemoGraph, createLocalGraphGetter } from './agent.js';
import { initializeObservability } from './observability.js';

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });
const tracing = initializeObservability();
const demo = process.env.DEMO_MODE === 'true';
if (!demo && !process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured');
const port = Number(process.env.MCP_HTTP_PORT ?? '3100');
if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new RangeError('Invalid MCP_HTTP_PORT');
const pool = demo ? undefined : new Pool({ connectionString: process.env.DATABASE_URL });
const getGraph = pool ? createLocalGraphGetter(pool) : (() => {
  const graph = createDemoGraph();
  return () => graph;
})();
const app = Fastify({ logger: true });
await app.register(mcpHttpPlugin, { prefix: '/mcp', getGraph, createCallbacks: tracing?.createCallbacks });
app.addHook('onClose', async () => { await pool?.end(); await tracing?.shutdown(); });
try {
  await app.listen({ host: '127.0.0.1', port });
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exitCode = 1;
}
