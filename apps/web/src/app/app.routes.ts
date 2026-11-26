import type { Routes } from '@angular/router';
import { authGuard, guestGuard, onboardedGuard } from './core/auth/guards';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [authGuard, onboardedGuard],
    title: 'I dag – Mundfuld',
    loadComponent: () => import('./features/diary/today').then((m) => m.Today),
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Log ind – Mundfuld',
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: 'signup',
    canActivate: [guestGuard],
    title: 'Opret konto – Mundfuld',
    loadComponent: () => import('./features/auth/signup').then((m) => m.Signup),
  },
  {
    path: 'onboarding',
    canActivate: [authGuard],
    title: 'Kom i gang – Mundfuld',
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.Onboarding),
  },
  { path: '**', redirectTo: '' },
];
