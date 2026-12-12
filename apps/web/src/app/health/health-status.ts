import { ChangeDetectionStrategy, Component, resource } from '@angular/core';
import { healthResponseSchema, problemDetailsSchema, type HealthResponse } from '@pantry-pilot/contracts';

@Component({
  selector: 'app-health-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="status-panel" aria-live="polite">
      <div class="status-copy">
        <span class="status-dot" aria-hidden="true" [class.is-loading]="health.isLoading()" [class.is-down]="health.status() === 'error' || health.value()?.status === 'degraded'"></span>
        <div>
          <p class="status-label">Estado do serviço</p>
          @if (health.isLoading()) { <p class="status-value">Verificando a cozinha…</p> }
          @else if (health.status() === 'error') { <p class="status-value">Não foi possível alcançar a API</p> }
          @else if (health.value()?.status === 'ok') { <p class="status-value">API e banco disponíveis</p> }
          @else if (health.value()?.status === 'degraded') { <p class="status-value">API disponível, banco em recuperação</p> }
          @else { <p class="status-value">Não foi possível alcançar a API</p> }
        </div>
      </div>
      <button type="button" (click)="health.reload()">Tentar novamente</button>
    </div>
  `,
  styles: `
    :host { display:block; }
    .status-panel { align-items:center; border-block:1px solid var(--line); display:flex; gap:1.25rem; justify-content:space-between; padding:1.2rem 0; }
    .status-copy { align-items:center; display:flex; gap:.8rem; }
    .status-dot { background:var(--sage); border-radius:50%; flex:none; height:.7rem; width:.7rem; }
    .status-dot.is-loading { animation:pulse 1s ease-in-out infinite; background:#c59b43; }
    .status-dot.is-down { background:var(--clay); }
    .status-label,.status-value { margin:0; }
    .status-label { color:var(--muted); font-family:var(--font-secondary); font-size:.75rem; text-transform:uppercase; }
    .status-value { font-size:1.05rem; margin-top:.18rem; }
    button { background:transparent; border:1px solid var(--ink); color:var(--ink); cursor:pointer; font:.68rem var(--font-label); letter-spacing:.11em; padding:.75rem .9rem; transition:background .2s ease,color .2s ease; }
    button:hover,button:focus-visible { background:var(--ink); color:var(--paper); }
    button:focus-visible { outline:2px solid var(--sage-deep); outline-offset:3px; }
    @keyframes pulse { 50% { opacity:.35; transform:scale(.75); } }
    @media (prefers-reduced-motion:reduce) { .status-dot.is-loading { animation:none; } button { transition:none; } }
  `,
})
export class HealthStatus {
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
}
