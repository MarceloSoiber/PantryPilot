import { createMcpHandler } from '@modelcontextprotocol/server';
import type { FastifyPluginAsync } from 'fastify';
import { Readable } from 'node:stream';
import { createMcpServer, type GetGraph, type CreateCallbacks } from './index.js';

export interface McpHttpOptions {
  getGraph: GetGraph;
  createCallbacks?: CreateCallbacks;
  /** Additional trusted hostnames, for explicitly configured reverse proxies. */
  allowedHosts?: readonly string[];
  /** Additional exact browser origins, including scheme and port. */
  allowedOrigins?: readonly string[];
}

const localhostHosts = ['localhost', '127.0.0.1', '[::1]'];
const developmentOrigins = ['http://localhost:4200', 'http://127.0.0.1:4200'];

/** Stateless MCP over HTTP. Each request owns and closes its SDK handler. */
export const mcpHttpPlugin: FastifyPluginAsync<McpHttpOptions> = async (app, options) => {
  const allowedHosts = new Set([...localhostHosts, ...(options.allowedHosts ?? [])].map((host) => host.toLowerCase()));
  const allowedOrigins = new Set([...developmentOrigins, ...(options.allowedOrigins ?? [])]);

  app.route({
    method: ['POST', 'GET', 'DELETE'],
    url: '/',
    bodyLimit: 64 * 1024,
    async handler(request, reply) {
      const host = request.headers.host;
      let requestOrigin: string;
      try {
        if (!host || /[\s/@\\]/.test(host)) throw new Error('Invalid host');
        const url = new URL(`${request.protocol}://${host}`);
        if (!allowedHosts.has(url.hostname.toLowerCase()) || url.host.toLowerCase() !== host.toLowerCase()) throw new Error('Invalid host');
        requestOrigin = url.origin;
      } catch {
        return reply.code(403).send({ error: 'Forbidden' });
      }

      const origin = request.headers.origin;
      if (origin && origin !== requestOrigin && !allowedOrigins.has(origin)) {
        return reply.code(403).send({ error: 'Forbidden' });
      }
      if (request.method !== 'POST') {
        return reply.header('Allow', 'POST').code(405).send({ error: 'Method Not Allowed' });
      }

      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      const handler = createMcpHandler(() => createMcpServer(options.getGraph, options.createCallbacks), { legacy: 'stateless', responseMode: 'auto' });
      try {
        const response = await handler.fetch(new Request(`${requestOrigin}/`, {
          method: 'POST', headers, body: request.body === undefined ? undefined : JSON.stringify(request.body),
        }));
        reply.code(response.status);
        response.headers.forEach((value, name) => reply.header(name, value));
        if (!response.body) {
          await handler.close();
          return reply.send();
        }
        const body = response.body;
        const stream = Readable.from((async function* () {
          const reader = body.getReader();
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              yield value;
            }
          } finally {
            reader.releaseLock();
            await handler.close();
          }
        })());
        return reply.send(stream);
      } catch (error) {
        await handler.close();
        throw error;
      }
    },
  });
};
