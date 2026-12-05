import Fastify from 'fastify';
import {
  healthResponseSchema,
  type HealthResponse,
} from '@pantry-pilot/contracts';
import { checkDatabaseHealth, type DatabaseHealthChecker } from './database.js';
import { registerChatRoute, type GraphLike } from './routes/chat.js';
import { toProblemDetails } from './errors.js';

export function buildApp(database: DatabaseHealthChecker, graph?: GraphLike) {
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
  return app;
}
