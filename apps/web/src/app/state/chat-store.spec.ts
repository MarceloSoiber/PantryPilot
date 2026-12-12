import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ChatEvent, type ChatService } from '../api/chat.service';
import { ChatStore } from './chat-store';
import { tokenize } from './tokenize';

function service(events: () => AsyncGenerator<ChatEvent>): ChatService {
  return { ask: vi.fn(events) } as unknown as ChatService;
}

describe('tokenize', () => {
  it('preserves whitespace, punctuation, and line breaks when reassembled', () => {
    const text = '  Olá,  cozinha!\nPronto?  ';
    expect(tokenize(text).join('')).toBe(text);
    expect(tokenize('')).toEqual([]);
  });
});

describe('ChatStore', () => {
  afterEach(() => vi.useRealTimers());

  it('separates the formatted source block from the answer and keeps retrieved documents distinct', async () => {
    vi.useFakeTimers();
    const store = new ChatStore(service(async function* () {
      yield { node: 'retrieve', documents: [{ title: 'Outro documento' }] };
      yield { node: 'answer', answer: 'Prepare o arroz.\n\nFontes consultadas:\n- Guia culinário: https://example.com/arroz' };
    }));
    const sent = store.send('Como preparar?');
    await vi.runAllTimersAsync();
    await sent;
    expect(store.messages()[1]).toMatchObject({
      text: 'Prepare o arroz.',
      sources: [{ title: 'Outro documento' }],
      citations: [{ label: 'Guia culinário', url: 'https://example.com/arroz', origin: 'example.com' }],
    });
    store.ngOnDestroy();
  });

  it('creates a placeholder and progressively reveals a complete answer while preserving source metadata', async () => {
    vi.useFakeTimers();
    const api = service(async function* () {
      yield { node: 'retrieve', documents: [{ title: 'Arroz', sourceUrl: 'https://example.com/' }] };
      yield { node: 'answer', answer: 'Cozinhe  o arroz.\nBom apetite!' };
    });
    const store = new ChatStore(api);
    const sent = store.send('  Como preparar?  ');
    expect(store.busy()).toBe(true);
    expect(store.messages()).toHaveLength(2);
    expect(store.messages()[0]).toMatchObject({ role: 'user', text: 'Como preparar?' });
    expect(store.messages()[1]).toMatchObject({ role: 'assistant', text: '' });
    expect(api.ask).toHaveBeenCalledWith('Como preparar?', expect.any(AbortSignal));
    await vi.advanceTimersByTimeAsync(1);
    expect(store.messages()[1]?.text).toBe('Cozinhe');
    await vi.advanceTimersByTimeAsync(1000);
    await sent;
    expect(store.messages()[1]).toMatchObject({
      role: 'assistant', text: 'Cozinhe  o arroz.\nBom apetite!',
      sources: [{ title: 'Arroz', sourceUrl: 'https://example.com/' }],
    });
    expect(store.completed()).toEqual(['retrieve', 'answer']);
    expect(store.busy()).toBe(false);
    store.ngOnDestroy();
  });

  it('replaces the placeholder with a fixed error and does not leak the internal error', async () => {
    const store = new ChatStore(service(async function* () {
      throw new Error('private internal details');
      yield { node: 'webSearch' };
    }));
    await store.send('Olá');
    const response = store.messages()[1];
    expect(response?.role).toBe('assistant');
    expect(response?.text).toContain('Não foi possível');
    expect(response?.text).not.toContain('private internal details');
    expect(store.busy()).toBe(false);
    store.ngOnDestroy();
  });

  it('clears the pending reveal timer when destroyed', async () => {
    vi.useFakeTimers();
    const store = new ChatStore(service(async function* () {
      yield { node: 'answer', answer: 'Uma resposta com várias palavras' };
    }));
    const sent = store.send('Olá');
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    const before = store.messages()[1]?.text;
    store.ngOnDestroy();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.messages()[1]?.text).toBe(before);
    await sent;
  });

  it('aborts an in-flight request when destroyed', async () => {
    let requestSignal: AbortSignal | undefined;
    const api = { async *ask(_question: string, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
      requestSignal = signal;
      await new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true }));
    } } as ChatService;
    const store = new ChatStore(api);
    const sent = store.send('Olá');
    store.ngOnDestroy();
    await sent;
    expect(requestSignal?.aborted).toBe(true);
    expect(store.messages()[1]?.text).toBe('');
  });
});
