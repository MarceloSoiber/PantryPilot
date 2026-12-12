import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { buildApp } from './app.js';
import { createPostgresHealthChecker } from './database.js';
import { createDemoGraph, createLocalGraphGetter } from './agent.js';
import { initializeObservability } from './observability.js';

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });
const tracing = initializeObservability();
const demo = process.env.DEMO_MODE === 'true';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl && !demo) {
  throw new Error('DATABASE_URL must be configured');
}

const timeoutMs = Number(process.env.HEALTHCHECK_TIMEOUT_MS ?? 1_000);
const pool = demo ? undefined : new Pool({
  connectionString: databaseUrl,
  connectionTimeoutMillis: timeoutMs,
  statement_timeout: timeoutMs,
});
const getGraph = pool ? createLocalGraphGetter(pool) : (() => {
  let graph: ReturnType<typeof createDemoGraph> | undefined;
  return () => graph ??= createDemoGraph();
})();
const app = buildApp(pool ? createPostgresHealthChecker(pool) : { check: async () => {} }, { getChatGraph: getGraph, getMcpGraph: getGraph, createCallbacks: tracing.createCallbacks, tokenBudget: tracing.tokenBudget });
app.addHook('onClose', async () => { await tracing?.shutdown(); });

async function start() {
  try {
    await app.listen({
      host: process.env.HOST ?? '127.0.0.1',
      port: Number(process.env.PORT ?? 3000),
    });
  } catch (error) {
    app.log.error(error);
    await tracing?.shutdown();
    await pool?.end();
    process.exit(1);
  }
}

void start();
