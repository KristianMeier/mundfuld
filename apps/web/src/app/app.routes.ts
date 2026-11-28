import type { Routes } from '@angular/router';
import { authGuard, consentGuard, guestGuard, onboardedGuard } from './core/auth/guards';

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
    // Beta "recipes" (TODO 8.7); the page itself says how to switch it on.
    path: 'opskrift',
    canActivate: [authGuard, onboardedGuard],
    title: 'Opskrift – Mundfuld.app',
    loadComponent: () => import('./features/recipes/recipe').then((m) => m.Recipe),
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
    // Public: the privacy text must be readable before sign-up.
    path: 'privatliv',
    title: 'Privatliv – Mundfuld.app',
    loadComponent: () => import('./features/privacy/privacy').then((m) => m.Privacy),
  },
  {
    // Public: how the AI works, the grounding rule and the latest eval results (TODO 8.11).
    path: 'saadan-virker-det',
    title: 'Sådan virker AI’en – Mundfuld.app',
    loadComponent: () => import('./features/how-it-works/how-it-works').then((m) => m.HowItWorks),
  },
  {
    // Household invitation link (beta "household"): /husstand#<token>. No guard: a
    // logged-out user is asked to log in and open the link again (the token stays in the #).
    path: 'husstand',
    title: 'Invitation – Mundfuld.app',
    loadComponent: () => import('./features/household/join').then((m) => m.HouseholdJoin),
  },
  {
    path: 'onboarding',
    canActivate: [authGuard],
    title: 'Kom i gang – Mundfuld.app',
    loadComponent: () => import('./features/goals/goals').then((m) => m.Goals),
  },
  {
    // Google/Apple users accept health-data processing and confirm 18+ here (SPEC.md 11).
    path: 'samtykke',
    canActivate: [consentGuard],
    title: 'Samtykke – Mundfuld.app',
    loadComponent: () => import('./features/auth/consent').then((m) => m.Consent),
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
