import { chatRequestSchema } from '@pantry-pilot/contracts';
import type { FastifyInstance } from 'fastify';
import { toChatEvents } from './chat-events.js';

export interface GraphLike {
  stream(input: { question: string }, options: { streamMode: 'updates' }):
    AsyncIterable<unknown> | Promise<AsyncIterable<unknown>>;
}

export function registerChatRoute(app: FastifyInstance, graph?: GraphLike): void {
  app.post('/api/chat', async (request, reply) => {
    const parsed = chatRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid chat request' });
    if (!graph) return reply.code(503).send({ error: 'Chat is unavailable' });

    reply.hijack();
    const response = reply.raw;
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    response.flushHeaders();
    let closed = false;
    response.on('close', () => { closed = true; });
    try {
      const stream = await graph.stream({ question: parsed.data.question }, { streamMode: 'updates' });
      for await (const chunk of stream) {
        if (closed) break;
        for (const event of toChatEvents(chunk)) {
          response.write(`event: node\ndata: ${JSON.stringify(event)}\n\n`);
        }
      }
    } catch {
      if (!closed) response.write(`event: error\ndata: ${JSON.stringify({ error: 'Chat execution failed' })}\n\n`);
    } finally {
      if (!closed) response.end();
    }
  });
}
