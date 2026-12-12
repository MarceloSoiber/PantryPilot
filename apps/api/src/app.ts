import Fastify from 'fastify';
import {
  healthResponseSchema,
  type HealthResponse,
} from '@pantry-pilot/contracts';
import { checkDatabaseHealth, type DatabaseHealthChecker } from './database.js';
import { registerChatRoute, type GetChatGraph } from './routes/chat.js';
import { toProblemDetails } from './errors.js';
import { mcpHttpPlugin, type GetGraph, type CreateCallbacks } from '@pantry-pilot/mcp-server';

export function buildApp(database: DatabaseHealthChecker, options: { getChatGraph?: GetChatGraph; getMcpGraph?: GetGraph; createCallbacks?: CreateCallbacks } = {}) {
  const app = Fastify({ logger: true });

  app.setErrorHandler((error, _request, reply) => {
    const problem = toProblemDetails(error);
    return reply.code(problem.status).type('application/problem+json').send(problem);
  });

  app.get('/api/health', async (_request, reply): Promise<HealthResponse> => {
    reply.header('Cache-Control', 'no-store');
    await checkDatabaseHealth(database);
    return healthResponseSchema.parse({ status: 'ok' });
  });

  registerChatRoute(app, options.getChatGraph, options.createCallbacks);
  if (options.getMcpGraph) void app.register(mcpHttpPlugin, { prefix: '/api/mcp', getGraph: options.getMcpGraph, createCallbacks: options.createCallbacks });
  return app;
}
