import { ChangeDetectionStrategy, Component, resource, signal } from '@angular/core';
import { healthResponseSchema, problemDetailsSchema, type HealthResponse } from '@pantry-pilot/contracts';
import { streamChat, type ChatEvent } from './chat-stream';

type Source = { title: string; sourceName?: string; sourceUrl?: string };
type Message = { role: 'user' | 'assistant'; text: string; sources?: Source[]; usedWebSearch?: boolean };

@Component({
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly messages = signal<Message[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly completed = signal<string[]>([]);
  protected readonly steps = [
    { id: 'retrieve', label: 'Buscar no acervo', detail: 'Receitas e técnicas disponíveis' },
    { id: 'grade', label: 'Verificar as fontes', detail: 'Cobertura para o seu pedido' },
    { id: 'webSearch', label: 'Complementar a busca', detail: 'Quando necessário e disponível' },
    { id: 'answer', label: 'Preparar a resposta', detail: 'Sugestão e orientações' },
  ];

  protected async submit(question: string, input: HTMLTextAreaElement): Promise<void> {
    const value = question.trim();
    if (!value || value.length > 4000 || this.busy()) return;
    input.value = '';
    this.messages.update((messages) => [...messages, { role: 'user', text: value }]);
    this.completed.set([]);
    this.error.set('');
    this.busy.set(true);
    let sources: Source[] = [];
    let usedWebSearch = false;
    try {
      await streamChat(value, (event: ChatEvent) => {
        this.completed.update((steps) => steps.includes(event.node) ? steps : [...steps, event.node]);
        if (event.node === 'retrieve') sources = event.documents;
        if (event.node === 'webSearch') usedWebSearch = true;
        if (event.node === 'answer') {
          this.messages.update((messages) => [...messages, { role: 'assistant', text: event.answer, sources, usedWebSearch }]);
        }
      });
    } catch {
      this.error.set('Não foi possível preparar a resposta. Tente novamente em instantes.');
    } finally {
      this.busy.set(false);
    }
  }

  protected readonly health = resource<HealthResponse, undefined>({
    loader: async ({ abortSignal }) => {
      const response = await fetch('/api/health', { signal: abortSignal });
      const payload: unknown = await response.json();

      if (!response.ok) {
        const problem = problemDetailsSchema.safeParse(payload);
        if (response.status === 503 && problem.success && problem.data.status === 503) {
          return { status: 'degraded' };
        }
        throw new Error('Não foi possível consultar a API.');
      }

      return healthResponseSchema.parse(payload);
    },
  });

  protected reloadHealth(): void {
    this.health.reload();
  }
}
