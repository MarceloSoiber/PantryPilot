import { Injectable, OnDestroy, signal } from '@angular/core';
import { ChatService, type ChatDocument } from '../api/chat.service';
import { tokenize } from './tokenize';
import { parseAnswer, type Citation } from './citation';
import { GraphStore } from './graph-store';

type Message = { role: 'user' | 'assistant'; text: string; sources?: ChatDocument[]; citations?: Citation[]; usedWebSearch?: boolean };
const ERROR_MESSAGE = 'Não foi possível preparar a resposta. Tente novamente em instantes.';

@Injectable()
export class ChatStore implements OnDestroy {
  readonly messages = signal<Message[]>([]);
  readonly busy = signal(false);
  readonly graph = new GraphStore();
  readonly completed = this.graph.completed;
  private destroyed = false;
  private controller?: AbortController;
  private timer?: ReturnType<typeof setTimeout>;
  private resolveDelay?: () => void;

  constructor(private readonly chat: ChatService) {}

  async send(question: string): Promise<void> {
    const value = question.trim();
    if (!value || value.length > 4000 || this.busy() || this.destroyed) return;
    this.busy.set(true);
    this.graph.start();
    this.messages.update((messages) => [...messages, { role: 'user', text: value }, { role: 'assistant', text: '' }]);
    let sources: ChatDocument[] = [];
    let usedWebSearch = false;
    let answer: string | undefined;
    this.controller = new AbortController();
    try {
      for await (const event of this.chat.ask(value, this.controller.signal)) {
        if (this.destroyed) return;
        this.graph.record(event);
        if (event.node === 'retrieve') sources = event.documents;
        if (event.node === 'webSearch') usedWebSearch = true;
        if (event.node === 'answer') answer = event.answer;
      }
      if (answer === undefined) throw new Error();
      if (this.destroyed) return;
      const parsed = parseAnswer(answer);
      this.updateAssistant({ text: '', sources, citations: parsed.citations, usedWebSearch });
      const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) {
        this.updateAssistant({ text: parsed.body });
      } else {
        let text = '';
        for (const token of tokenize(parsed.body)) {
          if (this.destroyed) return;
          text += token;
          this.updateAssistant({ text });
          await this.delay();
        }
      }
    } catch {
      if (!this.destroyed) {
        this.graph.fail();
        this.updateAssistant({ text: ERROR_MESSAGE, sources: [], usedWebSearch: false });
      }
    } finally {
      this.controller = undefined;
      if (!this.destroyed) this.busy.set(false);
    }
  }

  private updateAssistant(update: Partial<Message>): void {
    this.messages.update((messages) => messages.map((message, index) => index === messages.length - 1 ? { ...message, ...update } : message));
  }

  private delay(): Promise<void> {
    return new Promise((resolve) => {
      this.resolveDelay = resolve;
      this.timer = setTimeout(() => { this.timer = undefined; this.resolveDelay = undefined; resolve(); }, 70);
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.controller?.abort();
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.resolveDelay?.();
    this.timer = undefined;
    this.resolveDelay = undefined;
  }
}
