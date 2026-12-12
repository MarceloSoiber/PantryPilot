import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HealthStatus } from './health-status';

@Component({
  selector: 'app-health-page',
  imports: [HealthStatus, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <p class="eyebrow">PANTRYPILOT · ESTADO DO SERVIÇO</p>
      <h1>Como está<br /><em>a cozinha?</em></h1>
      <p class="intro">Consulte a disponibilidade informada pela API e pelo banco de dados.</p>
      <app-health-status />
      <p class="note">Esta verificação não confirma todas as dependências nem o funcionamento completo do assistente.</p>
      <a routerLink="/">← Voltar ao PantryPilot</a>
    </main>
  `,
  styles: `
    :host { color:var(--ink); display:block; font-family:var(--font-primary); min-height:100dvh; }
    main { box-sizing:border-box; margin:auto; max-width:60rem; padding:clamp(2rem,8vw,7rem); }
    .eyebrow { color:var(--sage-deep); font:700 .76rem var(--font-label); letter-spacing:.11em; margin:0 0 1.8rem; }
    h1 { font-size:clamp(3.4rem,8vw,7.4rem); font-weight:400; letter-spacing:-.07em; line-height:.86; margin:0; }
    h1 em { color:var(--clay); font-weight:400; }
    .intro { color:var(--muted); font-size:1.2rem; line-height:1.55; margin:2.4rem 0; }
    .note { color:var(--muted); font:.8rem/1.5 var(--font-secondary); margin:1rem 0 2rem; }
    a { color:var(--sage-deep); font:700 .78rem var(--font-label); }
    a:focus-visible { outline:2px solid var(--sage-deep); outline-offset:3px; }
  `,
})
export class HealthPage {}
