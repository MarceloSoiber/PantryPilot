import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import type { Callbacks } from '@langchain/core/callbacks/manager';
import { chatRequestSchema } from '@pantry-pilot/contracts';

export type { Callbacks };
export type CreateCallbacks = () => Callbacks | undefined;

export interface QuestionGraph {
  invoke(input: { question: string }, options?: { callbacks?: Callbacks }): Promise<{ finalAnswer: string }>;
}

export type GetGraph = () => QuestionGraph | Promise<QuestionGraph>;

/** Expose the existing culinary graph through a single tool. */
export function createMcpServer(getGraph: GetGraph, createCallbacks?: CreateCallbacks): McpServer {
  const server = new McpServer({ name: 'pantry-pilot', version: '0.1.0' });
  server.registerTool('perguntar', {
    title: 'Perguntar ao PantryPilot',
    description: 'Responde perguntas culinárias sobre ingredientes, receitas, substituições e técnicas com base nas evidências disponíveis. Pode informar quando não há evidências suficientes. Não substitui orientação médica, nutricional ou de segurança alimentar, nem garante ausência de alérgenos ou contaminação cruzada.',
    inputSchema: chatRequestSchema,
  }, async ({ question }) => {
    try {
      const graph = await getGraph();
      const callbacks = createCallbacks?.();
      const { finalAnswer } = await graph.invoke({ question }, callbacks ? { callbacks } : undefined);
      if (typeof finalAnswer !== 'string' || !finalAnswer.trim()) throw new Error('Invalid graph output');
      return { content: [{ type: 'text', text: finalAnswer }] };
    } catch {
      return { isError: true, content: [{ type: 'text', text: 'Não foi possível responder à pergunta neste momento.' }] };
    }
  });
  return server;
}

export function startStdio(server: McpServer) {
  return serveStdio(() => server);
}

export { mcpHttpPlugin } from './http.js';
export type { McpHttpOptions } from './http.js';
