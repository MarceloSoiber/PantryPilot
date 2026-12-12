import { signal } from '@angular/core';
import type { ChatEvent } from '../api/chat.service';

type Node = ChatEvent['node'];
type GraphStatus = 'idle' | 'running' | 'complete' | 'error';

/** Tracks observed completions; predictions are not node-start events. */
export class GraphStore {
  readonly completed = signal<Node[]>([]);
  readonly history = signal<Node[]>([]);
  readonly next = signal<Node | null>(null);
  readonly status = signal<GraphStatus>('idle');

  count(node: Node): number {
    return this.history().filter((item) => item === node).length;
  }

  start(): void {
    this.completed.set([]);
    this.history.set([]);
    this.next.set(null);
    this.status.set('running');
  }

  record(event: ChatEvent): void {
    this.history.update((items) => [...items, event.node]);
    this.completed.update((items) => items.includes(event.node) ? items : [...items, event.node]);
    switch (event.node) {
      case 'retrieve': this.next.set('grade'); break;
      case 'webSearch': this.next.set('retrieve'); break;
      case 'grade': this.next.set(event.sufficient ? 'answer' : null); break;
      case 'answer': this.next.set(null); this.status.set('complete'); break;
    }
  }

  fail(): void {
    this.next.set(null);
    this.status.set('error');
  }
}
