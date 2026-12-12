import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatStore } from './state/chat-store';
import { HealthStatus } from './health/health-status';

@Component({
  selector: 'app-home',
  imports: [HealthStatus, RouterLink],
  providers: [ChatStore],
  styleUrl: './home.css',
  templateUrl: './home.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly store = inject(ChatStore);
  protected readonly messages = this.store.messages;
  protected readonly busy = this.store.busy;
  protected readonly completed = this.store.completed;
  protected readonly steps = [
    { id: 'retrieve', label: 'Buscar no acervo', detail: 'Receitas e técnicas disponíveis' },
    { id: 'grade', label: 'Verificar as fontes', detail: 'Cobertura para o seu pedido' },
    { id: 'webSearch', label: 'Complementar a busca', detail: 'Quando necessário e disponível' },
    { id: 'answer', label: 'Preparar a resposta', detail: 'Sugestão e orientações' },
  ];

  protected submit(question: string, input: HTMLTextAreaElement): void {
    if (!question.trim() || question.trim().length > 4000 || this.busy()) return;
    input.value = '';
    void this.store.send(question);
  }
}
