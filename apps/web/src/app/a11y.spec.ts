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
          recent: vi.fn().mockResolvedValue([]),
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
