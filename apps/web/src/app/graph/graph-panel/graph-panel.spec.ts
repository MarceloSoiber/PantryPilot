import { TestBed } from '@angular/core/testing';
import { GraphStore } from '../../state/graph-store';
import { GraphPanel } from './graph-panel';

describe('painel do grafo', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [GraphPanel] }).compileComponents();
  });

  function render(graph: GraphStore) {
    const fixture = TestBed.createComponent(GraphPanel);
    fixture.componentRef.setInput('graph', graph);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('mostra progresso geral e apenas etapas observadas como concluídas', () => {
    const graph = new GraphStore();
    const { fixture, root } = render(graph);
    expect(root.textContent).not.toContain('Preparando a resposta');
    expect(root.querySelectorAll('li.done')).toHaveLength(0);

    graph.start();
    graph.record({ node: 'retrieve', documents: [] });
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Preparando a resposta');
    expect(root.querySelectorAll('li.done')).toHaveLength(1);
    expect(root.textContent).toContain('próxima prevista');
  });

  it('mostra o aviso de busca complementar apenas após seu evento', () => {
    const graph = new GraphStore();
    const { fixture, root } = render(graph);
    graph.start();
    graph.record({ node: 'retrieve', documents: [] });
    graph.record({ node: 'grade', sufficient: false, missingAspects: [] });
    fixture.detectChanges();
    expect(root.querySelector('.fallback-note')).toBeNull();

    graph.record({ node: 'webSearch' });
    fixture.detectChanges();
    expect(root.querySelector('.fallback-note')?.textContent).toContain('busca complementar foi concluída');
  });

  it('registra repetições e indica as etapas não executadas ao concluir', () => {
    const graph = new GraphStore();
    const { fixture, root } = render(graph);
    graph.start();
    graph.record({ node: 'retrieve', documents: [] });
    graph.record({ node: 'retrieve', documents: [] });
    graph.record({ node: 'grade', sufficient: true, missingAspects: [] });
    graph.record({ node: 'answer', answer: 'Pronto.' });
    fixture.detectChanges();
    expect(root.textContent).toContain('2 vezes');
    expect(root.querySelectorAll('li.done')).toHaveLength(3);
    expect(root.textContent).toContain('Não executada');
    expect(root.querySelector('.progress')).toBeNull();
  });

  it('sinaliza interrupção sem atribuir a falha a uma etapa específica', () => {
    const graph = new GraphStore();
    const { fixture, root } = render(graph);
    graph.start();
    graph.record({ node: 'retrieve', documents: [] });
    graph.fail();
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('A execução foi interrompida');
    expect(root.querySelectorAll('li.done')).toHaveLength(1);
    expect(root.querySelector('.progress')).toBeNull();
  });
});
