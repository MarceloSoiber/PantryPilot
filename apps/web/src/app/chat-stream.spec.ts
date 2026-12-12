import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChat, type ChatEvent } from './chat-stream';

function response(chunks: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

describe('streamChat', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reassembles SSE frames split across chunks and filters unsafe source URLs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([
      'event: node\r\ndata: {"node":"retrieve","documents":[{"title":"A","sourceUrl":"javascript:alert(1)"},',
      '{"title":"B","sourceUrl":"https://example.com/"}]}\r\n\r\nevent: node\ndata: {"node":"an',
      'swer","answer":"Olá!"}\n\n',
    ])));
    const events: ChatEvent[] = [];
    await streamChat('O que cozinhar?', (event) => events.push(event));
    expect(events).toEqual([
      { node: 'retrieve', documents: [{ title: 'A' }, { title: 'B', sourceUrl: 'https://example.com/' }] },
      { node: 'answer', answer: 'Olá!' },
    ]);
    expect(fetch).toHaveBeenCalledWith('/api/chat', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ question: 'O que cozinhar?' }),
    }));
  });

  it.each([
    ['server error event', response(['event: error\ndata: {"error":"private"}\n\n'])],
    ['incomplete execution', response(['event: node\ndata: {"node":"webSearch"}\n\n'])],
    ['invalid node', response(['event: node\ndata: {"node":"unknown"}\n\n'])],
    ['HTTP error', new Response('secret', { status: 503 })],
  ])('returns a generic error for %s', async (_name, result) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(result));
    await expect(streamChat('Oi', () => {})).rejects.toThrow('Não foi possível concluir a resposta. Tente novamente.');
  });
});
