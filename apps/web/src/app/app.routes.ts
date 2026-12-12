import { Routes } from '@angular/router';
import { Home } from './home';
import { HealthPage } from './health/health-page';

export const routes: Routes = [
  { path: '', component: Home, pathMatch: 'full' },
  { path: 'health', component: HealthPage },
];
