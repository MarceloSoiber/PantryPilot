import { chatRequestSchema } from '@pantry-pilot/contracts';
import type { Callbacks, CreateCallbacks } from '@pantry-pilot/mcp-server';
import type { FastifyInstance } from 'fastify';
import { toChatEvents } from './chat-events.js';
import { ServiceUnavailableError } from '../errors.js';

export interface GraphLike {
  stream(input: { question: string }, options: { streamMode: 'updates'; callbacks?: Callbacks }):
    AsyncIterable<unknown> | Promise<AsyncIterable<unknown>>;
}
export type GetChatGraph = () => GraphLike | Promise<GraphLike>;

export function registerChatRoute(app: FastifyInstance, getGraph?: GetChatGraph, createCallbacks?: CreateCallbacks): void {
  app.post('/api/chat', async (request, reply) => {
    const parsed = chatRequestSchema.parse(request.body);
    if (!getGraph) throw new ServiceUnavailableError();
    let graph: GraphLike;
    try {
      graph = await getGraph();
    } catch {
      throw new ServiceUnavailableError();
    }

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
      const callbacks = createCallbacks?.();
      const stream = await graph.stream({ question: parsed.question }, { streamMode: 'updates', ...(callbacks ? { callbacks } : {}) });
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
