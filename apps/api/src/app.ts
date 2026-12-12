import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import {
  healthResponseSchema,
  type HealthResponse,
} from '@pantry-pilot/contracts';
import { checkDatabaseHealth, type DatabaseHealthChecker } from './database.js';
import { registerChatRoute, type GetChatGraph } from './routes/chat.js';
import { RateLimitExceededError, toProblemDetails } from './errors.js';
import { mcpHttpPlugin, type GetGraph, type CreateCallbacks } from '@pantry-pilot/mcp-server';

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d*$/.test(value)) throw new RangeError(`${name} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new RangeError(`${name} must be a positive integer`);
  return parsed;
}

export function buildApp(database: DatabaseHealthChecker, options: { getChatGraph?: GetChatGraph; getMcpGraph?: GetGraph; createCallbacks?: CreateCallbacks; tokenBudget?: { isExceeded(): boolean } } = {}) {
  const app = Fastify({ logger: true });
  const max = positiveInteger(process.env.RATE_LIMIT_MAX, 100, 'RATE_LIMIT_MAX');
  const timeWindow = positiveInteger(process.env.RATE_LIMIT_WINDOW, 60_000, 'RATE_LIMIT_WINDOW');

  void app.register(rateLimit, { max, timeWindow, errorResponseBuilder: () => new RateLimitExceededError() });

  app.setErrorHandler((error, _request, reply) => {
    const problem = toProblemDetails(error);
    return reply.code(problem.status).type('application/problem+json').send(problem);
  });

  // Register routes after the plugin has installed its onRoute hook.
  void app.register(async (routes) => {
    routes.get('/api/health', { config: { rateLimit: false } }, async (_request, reply): Promise<HealthResponse> => {
      reply.header('Cache-Control', 'no-store');
      await checkDatabaseHealth(database);
      return healthResponseSchema.parse({ status: 'ok' });
    });

    registerChatRoute(routes, options.getChatGraph, options.createCallbacks, options.tokenBudget);
    if (options.getMcpGraph) void routes.register(mcpHttpPlugin, { prefix: '/api/mcp', getGraph: options.getMcpGraph, createCallbacks: options.createCallbacks });
  });
  return app;
}
