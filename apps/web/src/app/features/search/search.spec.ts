import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { FoodDetail, FoodSummary } from '@mundfuld/shared';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { da } from '../../shared/i18n/da';
import { SEARCH_DEBOUNCE_MS, Search } from './search';

// FCDB 1010 Leverpostej per 100 g (from the API test fixture).
const per100g = {
  kcal: 237.467,
  protein: 11.267,
  carbs: 4.7,
  fat: 19.2,
  fiber: 0.4,
  sugar: 3.7,
  salt: 1.795,
};
const leverpostej: FoodSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Leverpostej',
  source: 'fcdb',
  brand: null,
  category: 'Pålægsvarer',
  per100g,
  score: 1,
};
const detail: FoodDetail = {
  ...leverpostej,
  portionUnits: [{ unit: 'spsk', grams: 15 }],
  isFavorite: false,
};

describe('Search', () => {
  const foods = {
    search: vi.fn(),
    favorites: vi.fn(),
    recent: vi.fn(),
    detail: vi.fn(),
    setFavorite: vi.fn(),
  };
  const add = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers();
    foods.search.mockReset().mockResolvedValue([leverpostej]);
    foods.favorites.mockReset().mockResolvedValue([]);
    foods.recent.mockReset().mockResolvedValue([leverpostej]);
    foods.detail.mockReset().mockResolvedValue(detail);
    add.mockReset().mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [Search],
      providers: [
        provideRouter([]),
        { provide: FoodService, useValue: foods },
        { provide: DiaryService, useValue: { add } },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => vi.useRealTimers());

  async function setup() {
    const fixture = TestBed.createComponent(Search);
    fixture.componentRef.setInput('dato', '2026-11-26');
    fixture.componentRef.setInput('maaltid', 'lunch');
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await vi.runAllTimersAsync();
      fixture.detectChanges();
    };
    await settle();
    return { el, settle };
  }

  it('shows recent foods before typing', async () => {
    const { el } = await setup();
    expect(el.textContent).toContain(da.search.recent);
    expect(el.textContent).toContain('Leverpostej');
    expect(foods.search).not.toHaveBeenCalled();
  });

  it('debounces typing and only searches once', async () => {
    const { el, settle } = await setup();
    const input = el.querySelector<HTMLInputElement>('#q')!;
    for (const q of ['l', 'le', 'lev']) {
      input.value = q;
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 50);
    }
    await settle();
    expect(foods.search).toHaveBeenCalledTimes(1);
    expect(foods.search).toHaveBeenCalledWith('lev');
    expect(el.querySelector('[data-testid=results]')?.textContent).toContain(da.search.source.fcdb);
  });

  it('picks an amount and saves to the chosen date and meal', async () => {
    const { el, settle } = await setup();
    (el.querySelector('section ul button') as HTMLButtonElement).click();
    await settle();
    expect(el.textContent).toContain(da.search.save);
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.includes(da.search.save))!
      .click();
    await settle();
    expect(add).toHaveBeenCalledWith({
      date: '2026-11-26',
      meal: 'lunch',
      items: [
        { foodId: leverpostej.id, grams: 100, unit: null, unitCount: null, logSource: 'search' },
      ],
    });
  });

  it('refuses foods with incomplete nutrition', async () => {
    foods.recent.mockResolvedValue([{ ...leverpostej, per100g: { ...per100g, protein: null } }]);
    const { el, settle } = await setup();
    (el.querySelector('section ul button') as HTMLButtonElement).click();
    await settle();
    expect(foods.detail).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('ufuldstændige');
  });
});
