import type { Routes } from '@angular/router';
import { authGuard, guestGuard, onboardedGuard } from './core/auth/guards';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [authGuard, onboardedGuard],
    title: 'Dagbog – Mundfuld.app',
    loadComponent: () => import('./features/diary/diary').then((m) => m.Diary),
  },
  {
    path: 'search',
    canActivate: [authGuard, onboardedGuard],
    title: 'Find mad – Mundfuld.app',
    loadComponent: () => import('./features/search/search').then((m) => m.Search),
  },
  {
    path: 'log',
    canActivate: [authGuard, onboardedGuard],
    title: 'Log mad – Mundfuld.app',
    loadComponent: () => import('./features/log/log').then((m) => m.Log),
  },
  {
    path: 'barcode',
    canActivate: [authGuard, onboardedGuard],
    title: 'Scan stregkode – Mundfuld.app',
    loadComponent: () => import('./features/barcode/barcode').then((m) => m.Barcode),
  },
  {
    path: 'goals',
    canActivate: [authGuard, onboardedGuard],
    title: 'Mål – Mundfuld.app',
    data: { editing: true },
    loadComponent: () => import('./features/goals/goals').then((m) => m.Goals),
  },
  {
    path: 'historik',
    canActivate: [authGuard, onboardedGuard],
    title: 'Historik – Mundfuld.app',
    loadComponent: () => import('./features/history/history').then((m) => m.History),
  },
  {
    path: 'indstillinger',
    canActivate: [authGuard, onboardedGuard],
    title: 'Indstillinger – Mundfuld.app',
    loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
  },
  {
    // Public: the privacy text must be readable before sign-up. Placeholder until M9.
    path: 'privatliv',
    title: 'Privatliv – Mundfuld.app',
    loadComponent: () => import('./features/privacy/privacy').then((m) => m.Privacy),
  },
  {
    path: 'onboarding',
    canActivate: [authGuard],
    title: 'Kom i gang – Mundfuld.app',
    loadComponent: () => import('./features/goals/goals').then((m) => m.Goals),
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Log ind – Mundfuld.app',
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: 'signup',
    canActivate: [guestGuard],
    title: 'Opret konto – Mundfuld.app',
    loadComponent: () => import('./features/auth/signup').then((m) => m.Signup),
  },
  { path: '**', redirectTo: '' },
];
