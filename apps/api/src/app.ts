import Fastify from 'fastify';
import {
  healthResponseSchema,
  type HealthResponse,
} from '@pantry-pilot/contracts';
import { checkDatabaseHealth, type DatabaseHealthChecker } from './database.js';
import { registerChatRoute, type GraphLike } from './routes/chat.js';
import { toProblemDetails } from './errors.js';
import { mcpHttpPlugin, type GetGraph } from '@pantry-pilot/mcp-server';

export function buildApp(database: DatabaseHealthChecker, graph?: GraphLike, getGraph?: GetGraph) {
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

  registerChatRoute(app, graph);
  if (getGraph) void app.register(mcpHttpPlugin, { prefix: '/api/mcp', getGraph });
  return app;
}
