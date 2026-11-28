import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Activity, DiaryDay, DiaryEntry, Profile } from '@mundfuld/shared';
import { ActivityFileError, ActivityService } from '../../core/api/activity.service';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { HouseholdService } from '../../core/api/household.service';
import { SavedMealsService } from '../../core/api/saved-meals.service';
import { AuthService } from '../../core/auth/auth.service';
import { formatDayDa } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { Diary } from './diary';

const empty = { entries: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 } };

// Kcal for 90 g Rugbrød, fuldkorn, industrifremstillet (FCDB 1671) = 178.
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

function dayWith(target: number | null, entries: DiaryEntry[]): DiaryDay {
  const totals = entries.reduce(
    (a, e) => ({
      kcal: a.kcal + e.nutrition.kcal,
      protein: a.protein + e.nutrition.protein,
      carbs: a.carbs + e.nutrition.carbs,
      fat: a.fat + e.nutrition.fat,
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
  return {
    date: '2026-11-26',
    targets: { kcal: target, protein: null },
    totals,
    meals: {
      breakfast: { entries, totals },
      lunch: empty,
      dinner: empty,
      snack: empty,
    },
  };
}

const run: Activity = {
  id: 'a1',
  date: '2026-11-26',
  startedAt: '2026-11-26T06:30:00.000Z',
  sport: 'running',
  durationS: 2712,
  kcal: 450,
  source: 'fit',
};

describe('Diary', () => {
  const day = vi.fn();
  const saveFromDiary = vi.fn();
  const householdApi = {
    get: vi.fn(async () => ({ household: null, invitations: [] })),
    incoming: vi.fn(async () => []),
    share: vi.fn(),
  };
  const activityApi = {
    day: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    readFile: vi.fn(),
  };
  let current: ComponentFixture<Diary>;

  async function render(
    d: DiaryDay,
    opts: { betaFeatures?: Profile['betaFeatures']; activities?: Activity[] } = {},
  ) {
    day.mockResolvedValue(d);
    const list = opts.activities ?? [];
    activityApi.day.mockResolvedValue({
      date: d.date,
      activities: list,
      burnedKcal: list.reduce((s, a) => s + (a.kcal ?? 0), 0),
    });
    const profile = signal<Profile | null>({
      kcalTarget: d.targets.kcal,
      proteinGTarget: null,
      autoSendTranscript: false,
      betaFeatures: opts.betaFeatures ?? [],
    });
    await TestBed.configureTestingModule({
      imports: [Diary],
      providers: [
        provideRouter([]),
        { provide: DiaryService, useValue: { day } },
        { provide: FoodService, useValue: {} },
        {
          provide: ProfileService,
          useValue: { clear: vi.fn(), profile, load: vi.fn(async () => profile()) },
        },
        { provide: ActivityService, useValue: activityApi },
        { provide: AuthService, useValue: { signOut: vi.fn() } },
        { provide: SavedMealsService, useValue: { saveFromDiary } },
        { provide: HouseholdService, useValue: householdApi },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Diary);
    current = fixture;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows kcal left against the target, formatted in Danish', async () => {
    const el = await render(dayWith(2000, [bread]));
    expect(el.querySelector('[data-testid=kcal-big]')?.textContent).toMatch(
      /1\.822\s+kcal tilbage/,
    );
    expect(el.querySelector('[data-testid=meal-breakfast]')?.textContent).toContain(
      '2 skiver · 90 g',
    );
  });

  it('says "over" in neutral wording when the target is passed', async () => {
    const el = await render(
      dayWith(1200, [{ ...bread, nutrition: { ...bread.nutrition, kcal: 1300 } }]),
    );
    expect(el.querySelector('[data-testid=kcal-big]')?.textContent).toContain(da.diary.over);
    expect(el.querySelector('[data-testid=summary]')!.innerHTML).not.toMatch(/danger|red/);
  });

  it('shows eaten kcal when there is no target', async () => {
    const el = await render(dayWith(null, [bread]));
    expect(el.querySelector('[data-testid=kcal-big]')?.textContent).toMatch(/178\s+kcal spist/);
  });

  it('"Log mad" opens /log with the date and meal', async () => {
    const el = await render(dayWith(null, []));
    const link = [...el.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === da.diary.logFood,
    );
    expect(link?.getAttribute('href')).toMatch(/^\/log\?dato=\d{4}-\d{2}-\d{2}&maaltid=\w+$/);
  });

  it('has quick actions for barcode and search; navigation lives in the app shell', async () => {
    const el = await render(dayWith(null, []));
    expect(el.querySelector('[data-testid=barcode-link]')?.getAttribute('href')).toMatch(
      /^\/barcode\?/,
    );
    expect(el.querySelector('[data-testid=search-link]')?.getAttribute('href')).toMatch(
      /^\/search\?/,
    );
    expect(el.querySelector('nav')).toBeNull();
  });

  it('shows a helpful prompt on an empty day', async () => {
    const el = await render(dayWith(null, []));
    expect(el.textContent).toContain(da.diary.emptyDay);
    expect(el.textContent).toContain(da.diary.copyFromYesterday);
  });

  describe('Garmin-aktivitet (beta)', () => {
    beforeEach(() => vi.clearAllMocks());
    /** Lets the chain of awaits (read file → POST → reload the day) finish. */
    const settle = async () => {
      for (let i = 0; i < 5; i++) {
        current.detectChanges();
        await current.whenStable();
        await new Promise((r) => setTimeout(r, 0));
      }
      current.detectChanges();
    };

    it('shows nothing about activities when the beta feature is off', async () => {
      const el = await render(dayWith(2000, [bread]), { activities: [run] });
      expect(el.querySelector('[data-testid=activity]')).toBeNull();
      expect(activityApi.day).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid=kcal-big]')?.textContent).toMatch(/1\.822/);
    });

    it('lists the day’s activities and adds burned kcal to the budget', async () => {
      const el = await render(dayWith(2000, [bread]), {
        betaFeatures: ['garmin'],
        activities: [run, { ...run, id: 'a2', sport: 'swimming', kcal: null, durationS: 1500 }],
      });
      await settle();
      const section = el.querySelector('[data-testid=activity]')!;
      const rows = [...section.querySelectorAll('[data-testid=activity-row]')].map((r) =>
        r.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(rows[0]).toContain('Løb');
      expect(rows[0]).toContain('45 min');
      expect(rows[0]).toContain('450 kcal');
      expect(rows[1]).toContain('Svømning');
      expect(rows[1]).toContain(da.activity.noKcal);
      // 2.000 + 450 − 178 = 2.272 left; the goal says where the extra comes from.
      expect(el.querySelector('[data-testid=kcal-big]')?.textContent).toMatch(/2\.272/);
      expect(el.querySelector('[data-testid=goal-kcal]')?.textContent?.trim()).toBe(
        '2.000 + 450 forbrændt',
      );
      expect(el.querySelector('[data-testid=summary]')!.innerHTML).not.toMatch(/danger|red/);
    });

    it('shows burned kcal without inventing a target when there is none', async () => {
      const el = await render(dayWith(null, [bread]), {
        betaFeatures: ['garmin'],
        activities: [run],
      });
      await settle();
      expect(el.querySelector('[data-testid=kcal-big]')?.textContent).toMatch(/178\s+kcal spist/);
      expect(el.querySelector('[data-testid=burned]')?.textContent).toMatch(/450\s+kcal forbrændt/);
    });

    it('reads a .FIT file on the device and sends only the summary', async () => {
      const el = await render(dayWith(2000, []), { betaFeatures: ['garmin'] });
      await settle();
      const parsed = [
        {
          date: '2026-11-22',
          startedAt: '2026-11-22T07:30:00.000Z',
          sport: 'running',
          durationS: 2712,
          kcal: 512,
        },
      ];
      activityApi.readFile.mockResolvedValue(parsed);
      activityApi.add.mockResolvedValue({
        added: [{ ...parsed[0], id: 'n1', source: 'fit' }],
        duplicates: 0,
      });
      const input = el.querySelector<HTMLInputElement>('[data-testid=fit-input]')!;
      const file = new File([new Uint8Array([14, 16])], 'run.fit');
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await settle();
      expect(activityApi.readFile).toHaveBeenCalledWith(file);
      expect(activityApi.add).toHaveBeenCalledWith(parsed);
      expect(el.querySelector('[data-testid=notice]')?.textContent).toContain(
        da.activity.addedOn(1, formatDayDa('2026-11-22')),
      );
    });

    it('says so when the file was already added, and shows file errors in Danish', async () => {
      const el = await render(dayWith(2000, []), { betaFeatures: ['garmin'] });
      await settle();
      const input = el.querySelector<HTMLInputElement>('[data-testid=fit-input]')!;
      const pick = async () => {
        Object.defineProperty(input, 'files', {
          value: [new File([new Uint8Array([1])], 'x.fit')],
          configurable: true,
        });
        input.dispatchEvent(new Event('change'));
        await settle();
      };
      activityApi.readFile.mockResolvedValue([run]);
      activityApi.add.mockResolvedValue({ added: [], duplicates: 1 });
      await pick();
      expect(el.querySelector('[data-testid=notice]')?.textContent).toContain(
        da.activity.duplicates(1),
      );

      activityApi.add.mockClear();
      activityApi.readFile.mockRejectedValue(new ActivityFileError(da.activity.errors.NOT_FIT));
      await pick();
      expect(el.querySelector('[role=alert]')?.textContent).toContain(da.activity.errors.NOT_FIT);
      expect(activityApi.add).not.toHaveBeenCalled();
    });

    it('removes an activity', async () => {
      const el = await render(dayWith(2000, []), { betaFeatures: ['garmin'], activities: [run] });
      await settle();
      activityApi.remove.mockResolvedValue(undefined);
      activityApi.day.mockResolvedValue({ date: '2026-11-26', activities: [], burnedKcal: 0 });
      el.querySelector<HTMLButtonElement>('[aria-label="Fjern løb"]')!.click();
      await settle();
      expect(activityApi.remove).toHaveBeenCalledWith('a1');
      expect(el.querySelectorAll('[data-testid=activity-row]')).toHaveLength(0);
    });
  });

  describe('Gem som måltid (F8)', () => {
    beforeAll(() => {
      // jsdom has no <dialog> methods.
      HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.open = true;
      };
      HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      };
    });

    it('is only offered on meals with entries', async () => {
      const el = await render(dayWith(null, [bread]));
      expect(el.querySelector('[data-testid=save-meal-breakfast]')).not.toBeNull();
      expect(el.querySelector('[data-testid=save-meal-lunch]')).toBeNull();
    });

    it('asks for a name and saves the meal on the server', async () => {
      saveFromDiary.mockReset().mockResolvedValue({
        id: 'm1',
        name: 'Min morgenmad',
        createdAt: '2026-11-26T08:00:00.000Z',
        items: [],
        totals: { kcal: 178, protein: 4.9, carbs: 32.8, fat: 1.3 },
      });
      const el = await render(dayWith(null, [bread]));
      const fixture = current;
      (el.querySelector('[data-testid=save-meal-breakfast]') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const form = el.querySelector('dialog[aria-labelledby=save-meal-title] form')!;
      form.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      expect(el.textContent).toContain(da.savedMeals.nameRequired);
      expect(saveFromDiary).not.toHaveBeenCalled();

      const input = el.querySelector<HTMLInputElement>('#saved-meal-name')!;
      input.value = '  Min morgenmad ';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      form.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(saveFromDiary).toHaveBeenCalledWith(
        'Min morgenmad',
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        'breakfast',
      );
      expect(el.querySelector('[data-testid=notice]')?.textContent).toContain(
        da.savedMeals.saved('Min morgenmad'),
      );
    });
  });

  describe('beta "household"', () => {
    it('shows nothing about the household when the beta feature is off', async () => {
      householdApi.incoming.mockClear();
      const el = await render(dayWith(null, [bread]));
      expect(el.querySelector('[data-testid=share-meal-breakfast]')).toBeNull();
      expect(householdApi.incoming).not.toHaveBeenCalled();
    });

    it('offers "Del" on meals with entries and loads suggestions', async () => {
      const el = await render(dayWith(null, [bread]), { betaFeatures: ['household'] });
      expect(el.querySelector('[data-testid=share-meal-breakfast]')).not.toBeNull();
      expect(el.querySelector('[data-testid=share-meal-lunch]')).toBeNull();
      expect(householdApi.incoming).toHaveBeenCalled();
    });
  });
});
