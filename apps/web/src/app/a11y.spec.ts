import { type Type, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import axe from 'axe-core';
import type { DiaryDay, DiaryEntry, HistoryResponse } from '@mundfuld/shared';
import { AccountService, HistoryService } from './core/api/account.service';
import { ActivityService } from './core/api/activity.service';
import { BarcodeService } from './core/api/barcode.service';
import { DiaryService, FoodService } from './core/api/diary.service';
import { ProfileService } from './core/api/profile.service';
import { SavedMealsService } from './core/api/saved-meals.service';
import { AuthService } from './core/auth/auth.service';
import { Login } from './features/auth/login';
import { Signup } from './features/auth/signup';
import { Consent } from './features/auth/consent';
import { Diary } from './features/diary/diary';
import { History } from './features/history/history';
import { ReviewDraftService } from './features/log/review-draft';
import { HowItWorks } from './features/how-it-works/how-it-works';
import { Privacy } from './features/privacy/privacy';
import { Search } from './features/search/search';
import { Settings } from './features/settings/settings';
import { da } from './shared/i18n/da';

/**
 * Accessibility pass (M9): axe-core on the main screens with realistic data. jsdom has no
 * layout, so colour contrast is checked in a real browser instead (docs/decisions/M9.md).
 * Fails on serious and critical violations.
 */

const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
const bread: DiaryEntry = {
  id: 'e1',
  date: '2026-11-26',
  meal: 'breakfast',
  foodId: 'f1',
  foodName: 'Rugbrød, fuldkorn, industrifremstillet',
  source: 'fcdb',
  grams: 90,
  unit: 'skive',
  unitCount: 2,
  logSource: 'search',
  nutrition: { kcal: 178, protein: 4.9, carbs: 32.8, fat: 1.3 },
};
const day: DiaryDay = {
  date: '2026-11-26',
  targets: { kcal: 2000, protein: 90 },
  totals: bread.nutrition,
  meals: {
    breakfast: { entries: [bread], totals: bread.nutrition },
    lunch: { entries: [], totals: zero },
    dinner: { entries: [], totals: zero },
    snack: { entries: [], totals: zero },
  },
};
const history: HistoryResponse = {
  from: '2026-11-23',
  to: '2026-11-29',
  targets: { kcal: 2000, protein: null },
  days: Array.from({ length: 7 }, (_, i) => ({
    date: `2026-11-${23 + i}`,
    entryCount: i < 4 ? 3 : 0,
    totals: i < 4 ? { kcal: 1800 + i * 100, protein: 80, carbs: 200, fat: 60 } : zero,
  })),
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(async () => {
  // The Garmin beta is on, so the diary's activity section and the settings switch are checked.
  const profile = signal({
    kcalTarget: 2000,
    proteinGTarget: 90,
    autoSendTranscript: false,
    betaFeatures: ['garmin' as const],
  });
  await TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          isLoggedIn: computed(() => true),
          isDemo: computed(() => false),
          ensureLoaded: vi.fn(),
          signOut: vi.fn(),
          forgetSession: vi.fn(),
          startDemo: vi.fn(),
          signIn: vi.fn(),
          signUp: vi.fn(),
          // Both buttons shown, so axe checks them too.
          providers: vi.fn().mockResolvedValue({ google: true, apple: true }),
          signInSocial: vi.fn(),
          acceptConsent: vi.fn(),
        },
      },
      { provide: DiaryService, useValue: { day: vi.fn().mockResolvedValue(day) } },
      {
        provide: FoodService,
        useValue: {
          favorites: vi.fn().mockResolvedValue([]),
          recent: vi.fn().mockResolvedValue({ items: [], fromPlace: 0 }),
          search: vi.fn().mockResolvedValue([]),
        },
      },
      { provide: BarcodeService, useValue: { searchOff: vi.fn() } },
      {
        provide: SavedMealsService,
        useValue: {
          list: vi.fn().mockResolvedValue([
            {
              id: 's1',
              name: 'Min morgenmad',
              createdAt: '2026-11-20T07:00:00.000Z',
              items: [],
              totals: bread.nutrition,
            },
          ]),
        },
      },
      { provide: HistoryService, useValue: { range: vi.fn().mockResolvedValue(history) } },
      {
        provide: ProfileService,
        useValue: { profile, load: vi.fn().mockResolvedValue(profile()), clear: vi.fn() },
      },
      { provide: AccountService, useValue: { sources: vi.fn().mockResolvedValue([]) } },
      {
        provide: ActivityService,
        useValue: {
          day: vi.fn().mockResolvedValue({
            date: '2026-11-26',
            activities: [
              {
                id: 'a1',
                date: '2026-11-26',
                startedAt: '2026-11-26T06:30:00.000Z',
                sport: 'running',
                durationS: 2712,
                kcal: 450,
                source: 'demo',
              },
            ],
            burnedKcal: 450,
          }),
        },
      },
      { provide: ReviewDraftService, useValue: { draft: signal(null), clear: vi.fn() } },
    ],
  }).compileComponents();
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
});

async function violations(component: Type<unknown>) {
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  document.body.appendChild(host);
  try {
    const result = await axe.run(host, {
      rules: { 'color-contrast': { enabled: false } },
      resultTypes: ['violations'],
    });
    return result.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  } finally {
    host.remove();
  }
}

describe('axe (serious/critical) on the main screens', () => {
  it.each([
    ['login', Login],
    ['signup', Signup],
    ['consent', Consent],
    ['privacy', Privacy],
    ['how it works', HowItWorks],
    ['diary', Diary],
    ['search', Search],
    ['history', History],
    ['settings', Settings],
  ] as const)('%s', async (_name, component) => {
    expect(await violations(component)).toEqual([]);
  });
});

/** A small accessible-name computation: aria-labelledby, aria-label, <label>, then text. */
function accessibleName(el: Element): string {
  const byIds = el.getAttribute('aria-labelledby');
  if (byIds) {
    return byIds
      .split(/\s+/)
      .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
  }
  const label = el.getAttribute('aria-label');
  if (label) return label.trim();
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
    return [...(el.labels ?? [])]
      .map((l) => l.textContent ?? '')
      .join(' ')
      .trim();
  }
  return (el.textContent ?? '').trim();
}

describe('Indstillinger: names and switches (TODO 2)', () => {
  async function render() {
    const fixture = TestBed.createComponent(Settings);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    return { fixture, host };
  }

  it('gives every link, button, switch and select a short accessible name', async () => {
    const { host } = await render();
    try {
      const controls = [...host.querySelectorAll('a, button, input, select')].filter(
        (el) => !el.closest('dialog:not([open])'),
      );
      expect(controls.length).toBeGreaterThan(8);
      for (const el of controls) {
        expect(accessibleName(el), el.outerHTML.slice(0, 120)).not.toBe('');
      }
      const name = (id: string) => accessibleName(host.querySelector(`[data-testid=${id}]`)!);
      // The name is the action; the summary/hint is the description.
      expect(name('goals-link')).toBe(da.settings.goalsEdit);
      expect(name('export')).toBe(da.settings.export);
      expect(name('logout')).toBe(da.settings.logout);
      expect(name('delete-open')).toBe(da.settings.deleteAccount);
      expect(name('privacy-link')).toBe(da.settings.privacy);
      expect(host.querySelector('[data-testid=goals-link]')!.getAttribute('aria-describedby')).toBe(
        'goals-summary',
      );
    } finally {
      host.remove();
    }
  });

  it('announces "Send automatisk" as a named switch with its state', async () => {
    const { host } = await render();
    try {
      const sw = host.querySelector<HTMLInputElement>('[data-testid=auto-send]')!;
      expect(sw.getAttribute('role')).toBe('switch');
      expect(accessibleName(sw)).toBe(da.settings.autoSend);
      expect(sw.getAttribute('aria-checked')).toBe('false');
      expect(sw.checked).toBe(false);
      const beta = host.querySelector<HTMLInputElement>('[data-testid=beta-garmin]')!;
      expect(accessibleName(beta)).toBe(da.beta.features.garmin.title);
      expect(beta.getAttribute('aria-checked')).toBe('true');
    } finally {
      host.remove();
    }
  });
});
