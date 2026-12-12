import { Injectable } from '@angular/core';

export interface ChatDocument {
  title: string;
  sourceName?: string;
  sourceUrl?: string;
}

export type ChatEvent =
  | { node: 'retrieve'; documents: ChatDocument[] }
  | { node: 'grade'; sufficient: boolean; missingAspects: string[]; iterations?: number }
  | { node: 'webSearch' }
  | { node: 'answer'; answer: string };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function document(value: unknown): ChatDocument {
  if (!record(value) || typeof value['title'] !== 'string' ||
      (value['sourceName'] !== undefined && typeof value['sourceName'] !== 'string') ||
      (value['sourceUrl'] !== undefined && typeof value['sourceUrl'] !== 'string')) throw new Error();
  const result: ChatDocument = { title: value['title'] };
  if (typeof value['sourceName'] === 'string') result.sourceName = value['sourceName'];
  if (typeof value['sourceUrl'] === 'string') {
    try {
      const url = new URL(value['sourceUrl']);
      if (url.protocol === 'http:' || url.protocol === 'https:') result.sourceUrl = url.href;
    } catch { /* Ignore invalid source URLs. */ }
  }
  return result;
}

function parseNode(value: unknown): ChatEvent {
  if (!record(value)) throw new Error();
  switch (value['node']) {
    case 'retrieve':
      if (!Array.isArray(value['documents'])) throw new Error();
      return { node: 'retrieve', documents: value['documents'].map(document) };
    case 'grade': {
      const { sufficient, missingAspects, iterations } = value;
      if (typeof sufficient !== 'boolean' || !Array.isArray(missingAspects) ||
          !missingAspects.every((item) => typeof item === 'string') ||
          (iterations !== undefined && (!Number.isInteger(iterations) || (iterations as number) < 0))) throw new Error();
      return { node: 'grade', sufficient, missingAspects, ...(iterations === undefined ? {} : { iterations: iterations as number }) };
    }
    case 'webSearch': return { node: 'webSearch' };
    case 'answer':
      if (typeof value['answer'] !== 'string') throw new Error();
      return { node: 'answer', answer: value['answer'] };
    default: throw new Error();
  }
}

class StreamEventError extends Error {}

@Injectable({ providedIn: 'root' })
export class ChatService {
  /** Consume completed-node SSE updates, including frames split across chunks. */
  async *ask(question: string, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let finished = false;
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ question }), ...(signal ? { signal } : {}),
      });
      if (!response.ok || !response.body || !response.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream')) throw new Error();
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let answered = false;

      function consume(frame: string): ChatEvent | undefined {
        let eventName = 'message';
        const data: string[] = [];
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith(':')) continue;
          const separator = line.indexOf(':');
          const field = separator < 0 ? line : line.slice(0, separator);
          let value = separator < 0 ? '' : line.slice(separator + 1);
          if (value.startsWith(' ')) value = value.slice(1);
          if (field === 'event') eventName = value;
          if (field === 'data') data.push(value);
        }
        if (eventName === 'error') {
          const payload: unknown = JSON.parse(data.join('\n'));
          if (!record(payload) || typeof payload['error'] !== 'string' || !payload['error'].trim()) throw new Error();
          throw new StreamEventError(payload['error']);
        }
        if (eventName !== 'node') return undefined;
        return parseNode(JSON.parse(data.join('\n')) as unknown);
      }

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        let match: RegExpExecArray | null;
        while ((match = /\r?\n\r?\n/.exec(buffer)) !== null) {
          const frame = buffer.slice(0, match.index);
          buffer = buffer.slice(match.index + match[0].length);
          const event = consume(frame);
          if (event) {
            if (event.node === 'answer') answered = true;
            yield event;
          }
        }
        if (done) break;
      }
      if (buffer.trim() || !answered) throw new Error();
      finished = true;
    } catch (error) {
      if (error instanceof StreamEventError) throw new Error(error.message);
      throw new Error('Não foi possível concluir a resposta. Tente novamente.');
    } finally {
      if (reader) {
        if (!finished) await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    }
  }
}
