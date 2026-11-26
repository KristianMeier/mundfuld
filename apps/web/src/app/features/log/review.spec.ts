import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { type FoodCandidate, type ParseResult, nutritionForGrams } from '@mundfuld/shared';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { da } from '../../shared/i18n/da';
import { Review, amountLabel } from './review';

// Real FCDB values from apps/api/test/fixtures/fcdb-sample.json.
const RUGBROD = { kcal: 197.742, protein: 5.463, carbs: 36.466, fat: 1.454 }; // 1671
const RUGBROD_LYST = { kcal: 208.588, protein: 5.838, carbs: 40.22, fat: 1.176 }; // 413
const LEVERPOSTEJ = { kcal: 237.467, protein: 11.267, carbs: 4.7, fat: 19.2 }; // 1010

function cand(id: string, name: string, per100g: typeof RUGBROD, grams: number): FoodCandidate {
  return {
    foodId: id,
    name,
    source: 'fcdb',
    score: 1,
    per100g,
    computed: nutritionForGrams(per100g, grams),
  };
}

const ID = {
  rugbrod: '11111111-1111-4111-8111-111111111111',
  lyst: '22222222-2222-4222-8222-222222222222',
  lever: '33333333-3333-4333-8333-333333333333',
  ai: '44444444-4444-4444-8444-444444444444',
};

const result: ParseResult = {
  aiRequestId: ID.ai,
  note: 'Jeg har regnet med almindelig leverpostej.',
  items: [
    {
      aiName: 'rugbrød',
      quantity: { grams: 90, unit: 'skive', unitCount: 2 },
      aiConfidence: 'high',
      match: cand(ID.rugbrod, 'Rugbrød, fuldkorn, industrifremstillet', RUGBROD, 90),
      alternatives: [cand(ID.lyst, 'Rugbrød, lyst', RUGBROD_LYST, 90)],
      needsReview: false,
    },
    {
      aiName: 'leverpostej',
      quantity: { grams: 40 },
      aiConfidence: 'low',
      match: cand(ID.lever, 'Leverpostej', LEVERPOSTEJ, 40),
      alternatives: [],
      needsReview: true,
    },
    {
      aiName: 'frikadelle',
      quantity: { grams: 140 },
      aiConfidence: 'medium',
      match: null,
      alternatives: [],
      needsReview: true,
    },
  ],
};

describe('amountLabel', () => {
  it('shows units with the gram amount in Danish', () => {
    expect(amountLabel({ grams: 90, unit: 'skive', unitCount: 2 })).toBe('2 skiver ≈ 90 g');
    expect(amountLabel({ grams: 45, unit: 'skive', unitCount: 1 })).toBe('1 skive ≈ 45 g');
    expect(amountLabel({ grams: 12.5, unit: null, unitCount: null })).toBe('12,5 g');
  });
});

describe('Review', () => {
  const add = vi.fn();
  const detail = vi.fn();
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    add.mockReset().mockResolvedValue([]);
    detail.mockReset().mockResolvedValue({
      id: ID.rugbrod,
      name: 'Rugbrød, fuldkorn, industrifremstillet',
      source: 'fcdb',
      brand: null,
      category: null,
      per100g: { ...RUGBROD, fiber: null, sugar: null, salt: null },
      portionUnits: [{ unit: 'skive', grams: 45 }],
      isFavorite: false,
    });
    await TestBed.configureTestingModule({
      imports: [Review],
      providers: [
        provideRouter([]),
        { provide: DiaryService, useValue: { add } },
        { provide: FoodService, useValue: { detail } },
      ],
    }).compileComponents();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function render(r: ParseResult = result) {
    const fixture = TestBed.createComponent(Review);
    fixture.componentRef.setInput('result', r);
    fixture.componentRef.setInput('date', '2026-11-26');
    fixture.componentRef.setInput('initialMeal', 'lunch');
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
    return { el, settle, button, fixture };
  }

  const items = (el: HTMLElement) => [...el.querySelectorAll('[data-testid=review-items] > li')];

  it('shows FCDB names, amounts, kcal, protein, the AI note and review markers', async () => {
    const { el } = await render();
    expect(el.querySelector('[data-testid=ai-note]')?.textContent).toContain(result.note);
    const [bread, pate, unknown] = items(el);
    expect(bread?.textContent).toContain('Rugbrød, fuldkorn, industrifremstillet');
    expect(bread?.textContent).toContain('2 skiver ≈ 90 g');
    expect(bread?.textContent).toContain(`${nutritionForGrams(RUGBROD, 90).kcal} kcal`);
    expect(bread?.textContent).toContain('4,9 g protein');
    expect(bread?.textContent).not.toContain(da.review.needsReview);
    expect(pate?.textContent).toContain(da.review.needsReview);
    expect(unknown?.textContent).toContain(da.review.noMatch);
    expect(unknown?.textContent).toContain(da.review.searchSelf);
    // Nothing is saved before the user presses "Gem i dagbogen".
    expect(add).not.toHaveBeenCalled();
  });

  it('tapping the name shows alternatives; choosing one replaces the food', async () => {
    const { el, settle } = await render();
    const nameButton = items(el)[0]?.querySelector('button') as HTMLButtonElement;
    expect(nameButton.getAttribute('aria-expanded')).toBe('false');
    nameButton.click();
    await settle();
    expect(items(el)[0]?.textContent).toContain(da.review.alternatives);
    const alt = [...(items(el)[0]?.querySelectorAll('button') ?? [])].find((b) =>
      b.textContent?.includes('Rugbrød, lyst'),
    ) as HTMLButtonElement;
    alt.click();
    await settle();
    expect(items(el)[0]?.querySelector('button')?.textContent?.trim()).toBe('Rugbrød, lyst');
    expect(items(el)[0]?.textContent).toContain('90 g');
  });

  it('edits the amount with the AmountPicker using the food’s portion units', async () => {
    const { el, settle } = await render();
    (
      [...(items(el)[0]?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent?.trim() === da.review.editAmount,
      ) as HTMLButtonElement
    ).click();
    await settle();
    expect(detail).toHaveBeenCalledWith(ID.rugbrod);
    const plus = items(el)[0]?.querySelector('button[aria-label=Mere]') as HTMLButtonElement;
    plus.click();
    await settle();
    expect(items(el)[0]?.querySelector('[data-testid=amount]')?.textContent).toContain(
      '2,5 skiver ≈ 112,5 g',
    );
  });

  it('deletes items and saves the rest with aiRequestId, logSource text and the meal', async () => {
    const { el, settle, button } = await render();
    (items(el)[1]?.querySelector(`button[aria-label="Slet Leverpostej"]`) as HTMLElement).click();
    await settle();
    expect(items(el)).toHaveLength(2);
    button(da.review.save)!.click();
    await settle();
    expect(add).toHaveBeenCalledWith({
      date: '2026-11-26',
      meal: 'lunch',
      aiRequestId: ID.ai,
      // The unmatched "frikadelle" row is not saved.
      items: [{ foodId: ID.rugbrod, grams: 90, unit: 'skive', unitCount: 2, logSource: 'text' }],
    });
    expect(navigate).toHaveBeenCalled();
  });

  it('shows a friendly empty state with "Prøv igen" and "Søg manuelt"', async () => {
    const { el, button, fixture } = await render({
      aiRequestId: ID.ai,
      items: [],
      noFoodReason: 'Det lyder som en gåtur, ikke mad.',
    });
    expect(el.textContent).toContain('Det lyder som en gåtur, ikke mad.');
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    button(da.review.tryAgain)!.click();
    expect(retry).toHaveBeenCalled();
    const manual = [...el.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === da.review.searchManually,
    );
    expect(manual?.getAttribute('href')).toBe('/search?dato=2026-11-26&maaltid=lunch');
    expect(button(da.review.save)).toBeUndefined();
  });
});
