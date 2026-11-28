import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { type FoodCandidate, type ParseResult, nutritionForGrams } from '@mundfuld/shared';
import { PlaceService } from '../../core/api/places.service';
import { ProfileService } from '../../core/api/profile.service';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { LogService } from '../../core/api/log.service';
import { da } from '../../shared/i18n/da';
import { Review, amountLabel, applyRefine, rowFromItem, skippedLabel } from './review';
import { ReviewDraftService } from './review-draft';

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
  skipped: [],
};

/** Beta features are off unless a test switches them on. */
const profile = signal<{ betaFeatures: string[] } | null>(null);

describe('amountLabel', () => {
  it('shows units with the gram amount in Danish', () => {
    expect(amountLabel({ grams: 90, unit: 'skive', unitCount: 2 })).toBe('2 skiver ≈ 90 g');
    expect(amountLabel({ grams: 45, unit: 'skive', unitCount: 1 })).toBe('1 skive ≈ 45 g');
    expect(amountLabel({ grams: 12.5, unit: null, unitCount: null })).toBe('12,5 g');
    expect(amountLabel({ grams: 35, unit: 'skive', unitCount: 2 }, 'Pålægsvarer')).toBe(
      'pålæg til 2 skiver ≈ 35 g',
    );
    expect(amountLabel({ grams: 90, unit: 'skive', unitCount: 2 }, 'Brød')).toBe('2 skiver ≈ 90 g');
  });

  it('describes skipped items in kg or g', () => {
    expect(skippedLabel({ aiName: 'kartofler', grams: 5000, reason: 'grams_out_of_range' })).toBe(
      'Vi har ikke taget 5 kg kartofler med – tilføj det selv, hvis det er rigtigt.',
    );
    expect(skippedLabel({ aiName: 'smør', grams: 0.5, reason: 'grams_out_of_range' })).toContain(
      '0,5 g smør',
    );
  });
});

describe('Review', () => {
  const add = vi.fn();
  const detail = vi.fn();
  const refine = vi.fn();
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    profile.set(null);
    add.mockReset().mockResolvedValue([]);
    refine.mockReset();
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
        { provide: ProfileService, useValue: { profile } },
        provideRouter([]),
        { provide: DiaryService, useValue: { add } },
        { provide: FoodService, useValue: { detail } },
        { provide: LogService, useValue: { refine } },
      ],
    }).compileComponents();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    // RouterLink clicks (pick mode links) go through navigateByUrl.
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(ReviewDraftService).clear();
  });

  const tick = () => new Promise((r) => setTimeout(r));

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

  it('shows the source ⓘ only with the beta feature "sources"', async () => {
    const off = await render();
    expect(off.el.querySelector('[data-role=source-info]')).toBeNull();
    off.fixture.destroy();
    profile.set({ betaFeatures: ['sources'] });
    const { el } = await render();
    // One per matched row (the row without a match has no numbers to explain).
    expect(el.querySelectorAll('[data-role=source-info]')).toHaveLength(2);
    expect(el.querySelector('[data-role=source-info]')?.getAttribute('aria-label')).toBe(
      da.sources.open('Rugbrød, fuldkorn, industrifremstillet'),
    );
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

  it('beta "canteen": saves with the place and moves it to the top', async () => {
    const PLACE = '77777777-7777-4777-8777-777777777777';
    const places = TestBed.inject(PlaceService);
    places.places.set([
      { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Hjemme', lastUsedAt: null },
      { id: PLACE, name: 'Kantinen', lastUsedAt: null },
    ]);
    const { button, settle, fixture } = await render();
    fixture.componentRef.setInput('placeId', PLACE);
    await settle();
    button(da.review.save)!.click();
    await settle();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ placeId: PLACE }));
    expect(places.places()[0]).toMatchObject({ id: PLACE, lastUsedAt: expect.any(String) });
  });

  it('shows a friendly empty state with "Prøv igen" and "Søg manuelt"', async () => {
    const { el, button, fixture } = await render({
      aiRequestId: ID.ai,
      items: [],
      skipped: [],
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

  it('tells the user about skipped items, also when nothing else was found', async () => {
    const skipped = [{ aiName: 'kartofler', grams: 5000, reason: 'grams_out_of_range' as const }];
    const { el } = await render({ ...result, skipped });
    expect(el.querySelector('[data-testid=skipped]')?.textContent).toContain(
      'Vi har ikke taget 5 kg kartofler med',
    );
    const only = await render({ aiRequestId: ID.ai, items: [], skipped });
    expect(only.el.textContent).toContain(da.review.skippedTitle);
    expect(only.el.textContent).toContain('5 kg kartofler');
    expect(only.el.textContent).not.toContain(da.review.noItems);
  });

  it('says that rows without a match are not saved and not in the total', async () => {
    const { el } = await render();
    expect(el.querySelector('[data-testid=unmatched]')?.textContent).toContain(
      '1 vare uden match bliver ikke gemt',
    );
    const save = el.querySelector('button[data-role=save]');
    expect(save?.getAttribute('aria-describedby')).toBe('review-unmatched');
    const expected = nutritionForGrams(RUGBROD, 90).kcal + nutritionForGrams(LEVERPOSTEJ, 40).kcal;
    expect(el.querySelector('[data-testid=total]')?.textContent).toContain(`${expected} kcal`);
  });

  it('shows "Du har fjernet alle varer" when the user deletes every row', async () => {
    const { el, settle } = await render();
    for (let i = 0; i < 3; i++) {
      (items(el)[0]?.querySelector('button[data-role=delete]') as HTMLElement).click();
      await settle();
    }
    expect(el.textContent).toContain(da.review.allRemovedTitle);
    expect(el.textContent).not.toContain(da.review.noItemsTitle);
    await tick();
    expect(document.activeElement?.getAttribute('data-testid')).toBe('all-removed');
  });

  const buttonIn = (li: Element | undefined, text: string) =>
    [...(li?.querySelectorAll('button') ?? [])].find((b) =>
      b.textContent?.includes(text),
    ) as HTMLButtonElement;

  it('moves focus sensibly after choosing an alternative and after deleting', async () => {
    const { el, settle } = await render();
    (items(el)[0]?.querySelector('button[data-role=swap]') as HTMLButtonElement).click();
    await settle();
    buttonIn(items(el)[0], 'Rugbrød, lyst').click();
    await settle();
    await tick();
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      da.review.showAlternatives('Rugbrød, lyst'),
    );

    // Deleting the first row focuses the next row; deleting the last focuses "Gem i dagbogen".
    (items(el)[0]?.querySelector('button[data-role=delete]') as HTMLElement).click();
    await settle();
    await tick();
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      da.review.showAlternatives('Leverpostej'),
    );
    (items(el)[1]?.querySelector('button[data-role=delete]') as HTMLElement).click();
    await settle();
    await tick();
    expect(document.activeElement?.getAttribute('data-role')).toBe('save');
  });

  it('labels the amount buttons with the food name', async () => {
    const { el } = await render();
    const amountButtons = [...el.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === da.review.editAmount,
    );
    expect(amountButtons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Ret mængde for Rugbrød, fuldkorn, industrifremstillet',
      'Ret mængde for Leverpostej',
    ]);
  });

  it('ignores portion units that arrive after the user picked another food', async () => {
    let resolveDetail!: (v: unknown) => void;
    detail.mockReturnValueOnce(new Promise((r) => (resolveDetail = r)));
    const { el, settle } = await render();
    buttonIn(items(el)[0], da.review.editAmount).click();
    await settle();
    // Meanwhile: choose "Rugbrød, lyst", then open its amount picker before the old units arrive.
    (items(el)[0]?.querySelector('button[data-role=swap]') as HTMLButtonElement).click();
    await settle();
    buttonIn(items(el)[0], 'Rugbrød, lyst').click();
    await settle();
    resolveDetail({ portionUnits: [{ unit: 'skive', grams: 45 }] });
    await settle();
    // The old units were not applied to the new food, so its own units are fetched.
    buttonIn(items(el)[0], da.review.editAmount).click();
    await settle();
    expect(detail).toHaveBeenLastCalledWith(ID.lyst);
  });

  it('shows "allerede gemt" when the meal was saved before', async () => {
    add.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { error: { code: 'ALREADY_SAVED', message: 'Det her måltid er allerede gemt.' } },
      }),
    );
    const { el, settle, button } = await render();
    button(da.review.save)!.click();
    await settle();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(
      'Det her måltid er allerede gemt.',
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('"Søg selv" keeps the review; the picked food replaces that row on return', async () => {
    const drafts = TestBed.inject(ReviewDraftService);
    const first = await render();
    // Delete the bread first: the kept review must remember that too.
    (items(first.el)[0]?.querySelector('button[data-role=delete]') as HTMLElement).click();
    await first.settle();
    const link = [...first.el.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === da.review.searchSelf,
    )!;
    expect(link.getAttribute('href')).toBe('/search?pick=2&dato=2026-11-26&maaltid=lunch');
    link.click();
    expect(drafts.draft()?.rows.map((r) => r.key)).toEqual([1, 2]);
    first.fixture.destroy();

    // The search page hands back a food (real FCDB 1671 values) and /log resumes.
    drafts.completePick({
      target: 2,
      candidate: cand(ID.rugbrod, 'Rugbrød, fuldkorn, industrifremstillet', RUGBROD, 45),
      amount: { grams: 45, unit: 'skive', unitCount: 1 },
      units: [{ unit: 'skive', grams: 45 }],
    });
    expect(drafts.resume()?.result.aiRequestId).toBe(ID.ai);
    const back = await render();
    const rows = items(back.el);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Leverpostej');
    expect(rows[1]?.textContent).toContain('Rugbrød, fuldkorn, industrifremstillet');
    expect(rows[1]?.textContent).toContain('1 skive ≈ 45 g');
    expect(rows[1]?.textContent).toContain(`${nutritionForGrams(RUGBROD, 45).kcal} kcal`);
    expect(back.el.querySelector('[data-testid=unmatched]')).toBeNull();

    back.button(da.review.save)!.click();
    await back.settle();
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [
          { foodId: ID.lever, grams: 40, unit: null, unitCount: null, logSource: 'text' },
          { foodId: ID.rugbrod, grams: 45, unit: 'skive', unitCount: 1, logSource: 'text' },
        ],
      }),
    );
    expect(drafts.draft()).toBeNull();
  });

  it('"Tilføj vare manuelt" adds the picked food as a new row', async () => {
    const drafts = TestBed.inject(ReviewDraftService);
    const first = await render();
    const addLink = [...first.el.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === da.review.addManually,
    )!;
    expect(addLink.getAttribute('href')).toBe('/search?pick=new&dato=2026-11-26&maaltid=lunch');
    addLink.click();
    first.fixture.destroy();
    drafts.completePick({
      target: 'new',
      candidate: cand(ID.lyst, 'Rugbrød, lyst', RUGBROD_LYST, 30),
      amount: { grams: 30, unit: null, unitCount: null },
      units: [],
    });
    drafts.resume();
    const back = await render();
    expect(items(back.el)).toHaveLength(4);
    expect(items(back.el)[3]?.textContent).toContain('Rugbrød, lyst');
  });
  it('"Ret listen" (beta "refine") applies the edit list, highlights changes and can be undone', async () => {
    const none = await render();
    expect(none.el.querySelector('[data-testid=refine-panel]')).toBeNull();
    none.fixture.destroy();
    profile.set({ betaFeatures: ['refine'] });
    refine.mockResolvedValue({
      aiRequestId: ID.ai,
      changes: [
        { op: 'update_quantity', index: 0, quantity: { grams: 45, unit: 'skive', unitCount: 1 } },
        { op: 'remove_item', index: 2 },
      ],
      skipped: [],
    });
    const { el, settle } = await render();
    const textarea = el.querySelector('#refine-text') as HTMLTextAreaElement;
    textarea.value = 'kun én skive og fjern frikadellen';
    textarea.dispatchEvent(new Event('input'));
    (el.querySelector('[data-role=refine-submit]') as HTMLButtonElement).click();
    await settle();
    await settle();
    expect(refine).toHaveBeenCalledWith(
      expect.objectContaining({
        correction: 'kun én skive og fjern frikadellen',
        meal: 'lunch',
        items: [
          expect.objectContaining({
            name: 'Rugbrød, fuldkorn, industrifremstillet',
            grams: 90,
            foodId: ID.rugbrod,
          }),
          expect.objectContaining({ name: 'Leverpostej', grams: 40 }),
          expect.objectContaining({ name: 'frikadelle', foodId: null }),
        ],
      }),
    );
    expect(items(el)).toHaveLength(2);
    expect(items(el)[0]?.textContent).toContain('1 skive ≈ 45 g');
    expect(items(el)[0]?.getAttribute('data-changed')).toBe('updated');
    expect(items(el)[0]?.textContent).toContain(da.refine.updated);
    const status = el.querySelector('[data-testid=refine-status]')?.textContent ?? '';
    expect(status).toContain(da.refine.changed(2));
    expect(status).toContain(da.refine.removed('frikadelle'));
    expect(textarea.value).toBe('');

    (el.querySelector('[data-role=refine-undo]') as HTMLButtonElement).click();
    await settle();
    expect(items(el)).toHaveLength(3);
    expect(items(el)[0]?.textContent).toContain('2 skiver ≈ 90 g');
    expect(items(el)[0]?.getAttribute('data-changed')).toBeNull();
    expect(el.querySelector('[data-testid=refine-status]')?.textContent).toContain(
      da.refine.undone,
    );
  });

  it('"Ret listen" asks for text and shows server errors', async () => {
    profile.set({ betaFeatures: ['refine'] });
    const { el, settle } = await render();
    (el.querySelector('[data-role=refine-submit]') as HTMLButtonElement).click();
    await settle();
    expect(el.querySelector('#refine-error')?.textContent).toContain(da.refine.empty);
    expect(refine).not.toHaveBeenCalled();
    refine.mockRejectedValue(
      new HttpErrorResponse({
        status: 429,
        error: { error: { code: 'RATE_LIMITED', message: 'Du har brugt dine AI-logninger.' } },
      }),
    );
    const textarea = el.querySelector('#refine-text') as HTMLTextAreaElement;
    textarea.value = 'fjern kaffen';
    textarea.dispatchEvent(new Event('input'));
    (el.querySelector('[data-role=refine-submit]') as HTMLButtonElement).click();
    await settle();
    await settle();
    expect(el.querySelector('[data-testid=refine-status]')?.textContent).toContain(
      'Du har brugt dine AI-logninger.',
    );
    expect(items(el)).toHaveLength(3);
  });

  it('groups items by day and meal with beta "multiMeal" and saves each on its own date', async () => {
    profile.set({ betaFeatures: ['multiMeal'] });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 9, 30));
    try {
      const timed: ParseResult = {
        ...result,
        items: [
          { ...result.items[0]!, meal: 'breakfast' },
          { ...result.items[1]!, dateOffset: -1, meal: 'dinner', needsReview: false },
        ],
      };
      const { el, settle } = await render(timed);
      const groups = [...el.querySelectorAll('[data-testid=review-group]')];
      expect(groups.map((g) => g.querySelector('h3')?.textContent?.trim())).toEqual([
        'I går · Aftensmad',
        'I dag · Morgenmad',
      ]);
      expect(el.querySelector('#review-meal')).toBeNull();

      // Move yesterday's dinner to two days back.
      const day = groups[0]?.querySelector('[data-role=group-day]') as HTMLSelectElement;
      day.value = '-2';
      day.dispatchEvent(new Event('change'));
      await settle();
      expect(el.querySelector('[data-testid=review-group] h3')?.textContent?.trim()).toBe(
        'For 2 dage siden · Aftensmad',
      );

      (el.querySelector('button[data-role=save]') as HTMLButtonElement).click();
      await settle();
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          date: '2026-11-26',
          items: [
            expect.objectContaining({ foodId: ID.rugbrod, date: '2026-11-26', meal: 'breakfast' }),
            expect.objectContaining({ foodId: ID.lever, date: '2026-11-24', meal: 'dinner' }),
          ],
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('without the switch, time fields are ignored and nothing is grouped', async () => {
    const timed: ParseResult = {
      ...result,
      items: [{ ...result.items[1]!, dateOffset: -1, meal: 'dinner' }],
    };
    const { el, settle } = await render(timed);
    expect(el.querySelector('[data-testid=review-group]')).toBeNull();
    (el.querySelector('button[data-role=save]') as HTMLButtonElement).click();
    await settle();
    const sent = add.mock.calls[0]?.[0] as { items: Record<string, unknown>[] };
    expect(sent.items[0]).not.toHaveProperty('date');
    expect(sent.items[0]).not.toHaveProperty('meal');
  });
});

describe('applyRefine', () => {
  const rows = result.items.map((item, key) => rowFromItem(item, key));
  it('replaces and adds rows with new keys; indexes refer to the rows as sent', () => {
    const replacement = { ...result.items[0]!, aiName: 'rugbrød, lyst' };
    const out = applyRefine(
      rows,
      {
        aiRequestId: ID.ai,
        changes: [
          { op: 'replace_item', index: 0, item: replacement },
          { op: 'remove_item', index: 1 },
          { op: 'add_item', item: result.items[1]! },
          { op: 'remove_item', index: 9 },
        ],
        skipped: [],
      },
      3,
    );
    expect(out.rows.map((r) => r.key)).toEqual([0, 2, 3]);
    expect(out.rows[0]?.aiName).toBe('rugbrød, lyst');
    expect(out.nextKey).toBe(4);
    expect([...out.changed.entries()]).toEqual([
      [0, 'replaced'],
      [3, 'added'],
    ]);
    expect(out.removed).toEqual(['Leverpostej']);
  });
});
