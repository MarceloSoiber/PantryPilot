import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Home } from './home';
import { ChatStore } from './state/chat-store';
import { GraphStore } from './state/graph-store';

describe('interação do chat', () => {
  const store = {
    messages: signal([]),
    busy: signal(false),
    completed: signal([]),
    graph: new GraphStore(),
    send: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    store.busy.set(false);
    store.send.mockClear();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"status":"ok"}', { status: 200 })));
    await TestBed.configureTestingModule({ imports: [Home], providers: [provideRouter([])] })
      .overrideComponent(Home, { set: { providers: [{ provide: ChatStore, useValue: store }] } })
      .compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  function render() {
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLTextAreaElement>('textarea')!;
    const button = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    return { fixture, input, button };
  }

  it('desabilita o envio para texto vazio e enquanto está processando', () => {
    const { fixture, input, button } = render();
    expect(button.disabled).toBe(true);
    input.value = '  ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    input.value = 'Arroz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
    store.busy.set(true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
  });

  it('envia com Enter e limpa o campo', () => {
    const { fixture, input } = render();
    input.value = 'Como preparar arroz?';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    fixture.detectChanges();
    expect(enter.defaultPrevented).toBe(true);
    expect(store.send).toHaveBeenCalledWith('Como preparar arroz?');
    expect(input.value).toBe('');
  });

  it('permite o comportamento padrão de Shift+Enter e não envia', () => {
    const { fixture, input } = render();
    input.value = 'Duas linhas';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    expect(store.send).not.toHaveBeenCalled();
  });
});
