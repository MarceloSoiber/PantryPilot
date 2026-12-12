import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { GraphStore } from '../../state/graph-store';

@Component({
  selector: 'app-graph-panel',
  templateUrl: './graph-panel.html',
  styleUrl: './graph-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GraphPanel {
  readonly graph = input.required<GraphStore>();

  protected readonly steps = [
    { id: 'retrieve', label: 'Buscar no acervo', detail: 'Receitas e técnicas disponíveis' },
    { id: 'grade', label: 'Verificar as fontes', detail: 'Cobertura para o seu pedido' },
    { id: 'webSearch', label: 'Complementar a busca', detail: 'Quando necessário e disponível' },
    { id: 'answer', label: 'Preparar a resposta', detail: 'Sugestão e orientações' },
  ] as const;
}
