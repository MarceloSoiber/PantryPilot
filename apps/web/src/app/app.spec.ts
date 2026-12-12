import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from './app.routes';

describe('navegação e estado do serviço', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
    ));
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
  });

  afterEach(() => vi.unstubAllGlobals());

  async function navigate(url: string): Promise<RouterTestingHarness> {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness;
  }

  it('mostra a página inicial e o chat na rota raiz', async () => {
    const harness = await navigate('/');
    expect(harness.routeNativeElement?.textContent).toContain('Cozinhe bem');
    expect(harness.routeNativeElement?.querySelector('textarea')).toBeTruthy();
  });

  it('mostra o estado do serviço em /health', async () => {
    const harness = await navigate('/health');
    expect(harness.routeNativeElement?.textContent).toContain('API e banco disponíveis');
    expect(fetch).toHaveBeenCalledWith('/api/health', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('mostra recuperação do banco para um problema 503 válido', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
      type: 'about:blank', title: 'Serviço indisponível', status: 503, detail: 'Tente novamente.',
    }), { status: 503, headers: { 'Content-Type': 'application/problem+json' } }));
    const harness = await navigate('/health');
    expect(harness.routeNativeElement?.textContent).toContain('API disponível, banco em recuperação');
  });

  it('mostra erro quando o corpo de um 503 é inválido', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ status: 503 }), { status: 503 }));
    const harness = await navigate('/health');
    expect(harness.routeNativeElement?.textContent).toContain('Não foi possível alcançar a API');
  });
});
