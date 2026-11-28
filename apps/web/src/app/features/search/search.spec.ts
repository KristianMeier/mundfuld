import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  type FoodDetail,
  type FoodSummary,
  type SavedMeal,
  nutritionForGrams,
} from '@mundfuld/shared';
import { BarcodeService } from '../../core/api/barcode.service';
import { PlaceService } from '../../core/api/places.service';
import { ProfileService } from '../../core/api/profile.service';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { SavedMealsService } from '../../core/api/saved-meals.service';
import { localDateString } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { ReviewDraftService } from '../log/review-draft';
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

/** Beta features are off unless a test switches them on. */
const profile = signal<{ betaFeatures: string[] } | null>(null);

describe('Search', () => {
  const foods = {
    search: vi.fn(),
    favorites: vi.fn(),
    recent: vi.fn(),
    detail: vi.fn(),
    setFavorite: vi.fn(),
  };
  const add = vi.fn();
  const searchOff = vi.fn();
  const saved = { list: vi.fn(), log: vi.fn(), remove: vi.fn() };

  beforeEach(async () => {
    vi.useFakeTimers();
    foods.search.mockReset().mockResolvedValue([leverpostej]);
    foods.favorites.mockReset().mockResolvedValue([]);
    foods.recent.mockReset().mockResolvedValue({ items: [leverpostej], fromPlace: 0 });
    foods.detail.mockReset().mockResolvedValue(detail);
    add.mockReset().mockResolvedValue([]);
    searchOff.mockReset().mockResolvedValue([]);
    saved.list.mockReset().mockResolvedValue([]);
    saved.log.mockReset().mockResolvedValue([]);
    saved.remove.mockReset().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [Search],
      providers: [
        { provide: ProfileService, useValue: { profile } },
        provideRouter([]),
        { provide: FoodService, useValue: foods },
        { provide: DiaryService, useValue: { add } },
        { provide: BarcodeService, useValue: { searchOff } },
        { provide: SavedMealsService, useValue: saved },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => vi.useRealTimers());

  async function setup(pick?: string) {
    const fixture = TestBed.createComponent(Search);
    fixture.componentRef.setInput('dato', '2026-11-26');
    fixture.componentRef.setInput('maaltid', 'lunch');
    if (pick !== undefined) fixture.componentRef.setInput('pick', pick);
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

  it('pick mode: "Vælg" hands the food back to the review instead of saving', async () => {
    const drafts = TestBed.inject(ReviewDraftService);
    drafts.stash({
      result: { aiRequestId: '44444444-4444-4444-8444-444444444444', items: [], skipped: [] },
      date: '2026-11-26',
      meal: 'lunch',
      rows: [],
      nextKey: 0,
    });
    const complete = vi.spyOn(drafts, 'completePick');
    const { el, settle } = await setup('2');
    (el.querySelector('section ul button') as HTMLButtonElement).click();
    await settle();
    expect(el.textContent).not.toContain(da.search.save);
    expect(el.querySelector('#meal')).toBeNull();
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === da.search.pick)!
      .click();
    await settle();
    expect(add).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledWith({
      target: 2,
      candidate: {
        foodId: leverpostej.id,
        name: 'Leverpostej',
        source: 'fcdb',
        score: 1,
        per100g: { kcal: 237.467, protein: 11.267, carbs: 4.7, fat: 19.2 },
        computed: nutritionForGrams(per100g, 100),
        // The food group decides "pålæg til 2 skiver" on the review (shared units.ts).
        category: 'Pålægsvarer',
      },
      amount: { grams: 100, unit: null, unitCount: null },
      units: detail.portionUnits,
    });
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/log'], {
      queryParams: { dato: '2026-11-26', maaltid: 'lunch' },
    });
    expect(drafts.resume()).not.toBeNull();
  });

  it('without a kept review, ?pick saves as usual (e.g. after a reload)', async () => {
    const { el, settle } = await setup('new');
    (el.querySelector('section ul button') as HTMLButtonElement).click();
    await settle();
    expect(el.textContent).toContain(da.search.save);
    expect(el.textContent).not.toContain(da.search.pick);
  });

  it('refuses foods with incomplete nutrition', async () => {
    foods.recent.mockResolvedValue({
      items: [{ ...leverpostej, per100g: { ...per100g, protein: null } }],
      fromPlace: 0,
    });
    const { el, settle } = await setup();
    (el.querySelector('section ul button') as HTMLButtonElement).click();
    await settle();
    expect(foods.detail).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('ufuldstændige');
  });

  it('searches Open Food Facts only when the button is pressed', async () => {
    const skyr: FoodSummary = {
      ...leverpostej,
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Bio-Skyr natur',
      source: 'off',
      brand: 'Bio Skyr Thise von Senns',
    };
    searchOff.mockResolvedValue([skyr]);
    const { el, settle } = await setup();
    const input = el.querySelector<HTMLInputElement>('#q')!;
    input.value = 'skyr';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(searchOff).not.toHaveBeenCalled();
    const button = el.querySelector<HTMLButtonElement>('[data-testid=off-search]')!;
    expect(button.textContent).toContain(da.search.offSearch);
    button.click();
    await settle();
    expect(searchOff).toHaveBeenCalledExactlyOnceWith('skyr');
    const off = el.querySelector('[data-testid=off-results]')!;
    expect(off.textContent).toContain('Bio-Skyr natur');
    expect(off.textContent).toContain(da.search.source.off);
    expect(off.textContent).toContain(da.search.offAttribution);

    input.value = 'skyr natur';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(el.querySelector('[data-testid=off-results]')).toBeNull();
    expect(searchOff).toHaveBeenCalledTimes(1);
  });

  describe('saved meals (F8)', () => {
    const meal: SavedMeal = {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Min standardmorgenmad',
      createdAt: '2026-11-20T08:00:00.000Z',
      items: [
        {
          foodId: leverpostej.id,
          foodName: 'Leverpostej',
          source: 'fcdb',
          grams: 30,
          unit: null,
          unitCount: null,
        },
      ],
      totals: nutritionForGrams(per100g, 30),
    };

    it('explains how to make one when there are none', async () => {
      const { el } = await setup();
      expect(el.querySelector('[data-testid=saved-meals]')?.textContent).toContain(
        da.savedMeals.empty,
      );
    });

    it('logs a saved meal with one tap into the chosen meal and goes back', async () => {
      saved.list.mockResolvedValue([meal]);
      const { el, settle } = await setup();
      const section = el.querySelector('[data-testid=saved-meals]') as HTMLElement;
      expect(section.textContent).toContain('Min standardmorgenmad');
      expect(section.textContent).toContain('1 vare');
      const button = section.querySelector(
        `button[aria-label="${da.savedMeals.logLabel(meal.name, 'Frokost')}"]`,
      ) as HTMLButtonElement;
      button.click();
      await settle();
      expect(saved.log).toHaveBeenCalledWith(meal.id, '2026-11-26', 'lunch');
      // The diary drops ?dato when it is today, so the expectation depends on the clock.
      const isToday = localDateString() === '2026-11-26';
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/'], {
        queryParams: isToday ? {} : { dato: '2026-11-26' },
      });
    });

    it('deletes a saved meal', async () => {
      saved.list.mockResolvedValue([meal]);
      const { el, settle } = await setup();
      (
        el.querySelector(
          `button[aria-label="${da.savedMeals.deleteLabel(meal.name)}"]`,
        ) as HTMLButtonElement
      ).click();
      await settle();
      expect(saved.remove).toHaveBeenCalledWith(meal.id);
      expect(el.textContent).toContain(da.savedMeals.deleted);
      expect(el.textContent).not.toContain('Min standardmorgenmad');
    });

    it('shows an error with a retry when the lists fail to load', async () => {
      saved.list.mockRejectedValue(new Error('offline'));
      const { el, settle } = await setup();
      expect(el.querySelector('[role=alert]')).not.toBeNull();
      saved.list.mockResolvedValue([]);
      const retry = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === da.common.retry,
      ) as HTMLButtonElement;
      retry.click();
      await settle();
      expect(el.querySelector('[role=alert]')).toBeNull();
      expect(saved.list).toHaveBeenCalledTimes(2);
    });
  });

  describe('beta "canteen"', () => {
    const PLACE = '77777777-7777-4777-8777-777777777777';
    const rugbrod: FoodSummary = {
      ...leverpostej,
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Rugbrød',
    };

    afterEach(() => profile.set(null));

    it('shows the active place’s foods first under their own heading', async () => {
      profile.set({ betaFeatures: ['canteen'] });
      const places = TestBed.inject(PlaceService);
      places.places.set([{ id: PLACE, name: 'Kantinen', lastUsedAt: null }]);
      places.loaded.set(true);
      places.activeId.set(PLACE);
      foods.recent.mockImplementation((id?: string | null) =>
        Promise.resolve(
          id === PLACE
            ? { items: [rugbrod, leverpostej], fromPlace: 1 }
            : { items: [leverpostej, rugbrod], fromPlace: 0 },
        ),
      );
      const { el, settle } = await setup();
      expect(foods.recent).toHaveBeenCalledWith(PLACE);
      const atPlace = el.querySelector('[data-testid=recent-at-place]');
      expect(atPlace?.textContent).toContain(da.canteen.recentAt('Kantinen'));
      expect(atPlace?.textContent).toContain('Rugbrød');
      expect(atPlace?.textContent).not.toContain('Leverpostej');

      const select = el.querySelector<HTMLSelectElement>('[data-testid=recent-place]')!;
      select.value = '';
      select.dispatchEvent(new Event('change'));
      await settle();
      expect(foods.recent).toHaveBeenLastCalledWith(null);
      expect(el.querySelector('[data-testid=recent-at-place]')).toBeNull();
    });

    it('asks for the plain list without the switch', async () => {
      const { el } = await setup();
      expect(foods.recent).toHaveBeenCalledWith();
      expect(el.querySelector('[data-testid=recent-place]')).toBeNull();
    });
  });
});
