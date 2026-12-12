import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatService, type ChatEvent } from './api/chat.service';

function response(chunks: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

async function collect(question: string): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  for await (const event of new ChatService().ask(question)) events.push(event);
  return events;
}

describe('ChatService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reassembles SSE frames split across chunks and filters unsafe source URLs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([
      'event: node\r\ndata: {"node":"retrieve","documents":[{"title":"A","sourceUrl":"javascript:alert(1)"},',
      '{"title":"B","sourceUrl":"https://example.com/"}]}\r\n\r\nevent: node\ndata: {"node":"an',
      'swer","answer":"Olá!"}\n\n',
    ])));
    const events = await collect('O que cozinhar?');
    expect(events).toEqual([
      { node: 'retrieve', documents: [{ title: 'A' }, { title: 'B', sourceUrl: 'https://example.com/' }] },
      { node: 'answer', answer: 'Olá!' },
    ]);
    expect(fetch).toHaveBeenCalledWith('/api/chat', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ question: 'O que cozinhar?' }),
    }));
  });

  it.each([
    ['incomplete execution', response(['event: node\ndata: {"node":"webSearch"}\n\n'])],
    ['invalid node', response(['event: node\ndata: {"node":"unknown"}\n\n'])],
    ['HTTP error', new Response('secret', { status: 503 })],
  ])('returns a generic error for %s', async (_name, result) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(result));
    await expect(collect('Oi')).rejects.toThrow('Não foi possível concluir a resposta. Tente novamente.');
  });

  it('propagates the message from an error event', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([
      'event: error\ndata: {"error":"Chat execution failed"}\n\n',
    ])));
    await expect(collect('Oi')).rejects.toThrow('Chat execution failed');
  });

  it('emits complete events before the stream ends and cancels the reader when the consumer stops', async () => {
    const encoder = new TextEncoder();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: node\ndata: {"node":"webSearch"}\n\n'));
      },
      cancel,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, {
      headers: { 'Content-Type': 'text/event-stream' },
    })));

    const iterator = new ChatService().ask('Oi');
    await expect(iterator.next()).resolves.toEqual({ value: { node: 'webSearch' }, done: false });
    await iterator.return(undefined);
    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
  });
});
