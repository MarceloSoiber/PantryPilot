import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatService } from './api/chat.service';
import { HealthStatus } from './health/health-status';

type Source = { title: string; sourceName?: string; sourceUrl?: string };
type Message = { role: 'user' | 'assistant'; text: string; sources?: Source[]; usedWebSearch?: boolean };

@Component({
  selector: 'app-home',
  imports: [HealthStatus, RouterLink],
  styleUrl: './home.css',
  templateUrl: './home.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly chat = inject(ChatService);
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
      for await (const event of this.chat.ask(value)) {
        this.completed.update((steps) => steps.includes(event.node) ? steps : [...steps, event.node]);
        if (event.node === 'retrieve') sources = event.documents;
        if (event.node === 'webSearch') usedWebSearch = true;
        if (event.node === 'answer') {
          this.messages.update((messages) => [...messages, { role: 'assistant', text: event.answer, sources, usedWebSearch }]);
        }
      }
    } catch {
      this.error.set('Não foi possível preparar a resposta. Tente novamente em instantes.');
    } finally {
      this.busy.set(false);
    }
  }
}
