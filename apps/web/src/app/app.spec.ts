import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
      ),
    );

    await TestBed.configureTestingModule({
      imports: [App],
    })
      .compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Cozinhe bem');
  });

  it('shows database recovery when health returns a valid 503 problem', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
      type: 'about:blank', title: 'Serviço indisponível', status: 503, detail: 'Tente novamente.',
    }), { status: 503, headers: { 'Content-Type': 'application/problem+json' } }));
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('API disponível, banco em recuperação');
  });

  it('does not treat an invalid 503 problem as a database health response', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ status: 503 }), { status: 503 }));
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Não foi possível alcançar a API');
  });
});
