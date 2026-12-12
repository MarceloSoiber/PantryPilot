import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChatStore } from './state/chat-store';
import { HealthStatus } from './health/health-status';
import { GraphPanel } from './graph/graph-panel/graph-panel';

@Component({
  selector: 'app-home',
  imports: [HealthStatus, RouterLink, GraphPanel],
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
  protected readonly graph = this.store.graph;
  protected readonly draft = signal('');


  protected submit(question: string, input: HTMLTextAreaElement): void {
    if (!question.trim() || question.trim().length > 4000 || this.busy()) return;
    input.value = '';
    this.draft.set('');
    void this.store.send(question);
  }

  protected onQuestionKeydown(event: KeyboardEvent, input: HTMLTextAreaElement): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    this.submit(input.value, input);
  }
}
