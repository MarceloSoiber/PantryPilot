import { ChangeDetectionStrategy, Component, resource } from '@angular/core';
import { healthResponseSchema, problemDetailsSchema, type HealthResponse } from '@pantry-pilot/contracts';

@Component({
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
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

  protected reloadHealth(): void {
    this.health.reload();
  }
}
