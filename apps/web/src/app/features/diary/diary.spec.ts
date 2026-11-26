import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { DiaryDay, DiaryEntry } from '@mundfuld/shared';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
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

describe('Diary', () => {
  const day = vi.fn();

  async function render(d: DiaryDay) {
    day.mockResolvedValue(d);
    await TestBed.configureTestingModule({
      imports: [Diary],
      providers: [
        provideRouter([]),
        { provide: DiaryService, useValue: { day } },
        { provide: FoodService, useValue: {} },
        { provide: ProfileService, useValue: { clear: vi.fn() } },
        { provide: AuthService, useValue: { signOut: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Diary);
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
    expect(el.innerHTML).not.toMatch(/danger|red/);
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

  it('links to history and settings from a compact header', async () => {
    const el = await render(dayWith(null, []));
    const nav = el.querySelector('header nav')!;
    expect([...nav.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/historik',
      '/indstillinger',
    ]);
    expect(nav.querySelector('select, button')).toBeNull();
  });

  it('shows a helpful prompt on an empty day', async () => {
    const el = await render(dayWith(null, []));
    expect(el.textContent).toContain(da.diary.emptyDay);
    expect(el.textContent).toContain(da.diary.copyFromYesterday);
  });
});
