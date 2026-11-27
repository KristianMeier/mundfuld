import type { FoodCandidate, ParseResult } from '@mundfuld/shared';
import {
  amountFrom,
  amountLabel,
  chooseAlternative,
  convertCount,
  editorStart,
  entriesFrom,
  parseDaNumber,
  reviewTotals,
  rowsFrom,
  skippedLabel,
  stepCount,
  unmatchedCount,
} from './review';

const rugbroed: FoodCandidate = {
  foodId: '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
  name: 'Rugbrød, fuldkorn',
  source: 'fcdb',
  score: 0.9,
  per100g: { kcal: 210, protein: 6, carbs: 38, fat: 2 },
  computed: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
};
const franskbroed: FoodCandidate = {
  ...rugbroed,
  foodId: '7a1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d',
  name: 'Franskbrød',
  per100g: { kcal: 260, protein: 8, carbs: 50, fat: 3 },
};

const result: ParseResult = {
  aiRequestId: '0b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d',
  items: [
    {
      aiName: 'rugbrød',
      quantity: { grams: 90, unit: 'skive', unitCount: 2 },
      aiConfidence: 'high',
      match: rugbroed,
      alternatives: [franskbroed],
      needsReview: false,
    },
    {
      aiName: 'frikadelle',
      quantity: { grams: 120 },
      aiConfidence: 'medium',
      match: null,
      alternatives: [],
      needsReview: true,
    },
  ],
  skipped: [{ aiName: 'kartofler', grams: 5000, reason: 'grams_out_of_range' }],
};

const opts = {
  date: '2026-11-27',
  meal: 'lunch' as const,
  aiRequestId: result.aiRequestId,
  logSource: 'text' as const,
};

const units = [
  { unit: 'skive', grams: 45 },
  { unit: 'stk', grams: 60 },
];

describe('review helpers', () => {
  it('labels amounts like the web', () => {
    expect(amountLabel({ grams: 90, unit: 'skive', unitCount: 2 })).toBe('2 skiver ≈ 90 g');
    expect(amountLabel({ grams: 45, unit: 'skive', unitCount: 1 })).toBe('1 skive ≈ 45 g');
    expect(amountLabel({ grams: 12.5 })).toBe('12,5 g');
    expect(amountLabel({ grams: 30, unit: 'g', unitCount: 30 })).toBe('30 g');
    expect(skippedLabel(result.skipped[0]!)).toMatch(/^Vi har ikke taget 5 kg kartofler med/);
  });

  it('only counts and saves matched rows, with aiRequestId and the log source', () => {
    const rows = rowsFrom(result);
    expect(unmatchedCount(rows)).toBe(1);
    expect(reviewTotals(rows).kcal).toBe(189);
    expect(entriesFrom(rows, opts)).toEqual({
      date: opts.date,
      meal: opts.meal,
      aiRequestId: opts.aiRequestId,
      items: [
        { foodId: rugbroed.foodId, grams: 90, unit: 'skive', unitCount: 2, logSource: 'text' },
      ],
    });
    expect(entriesFrom(rows, { ...opts, logSource: 'photo_voice' })?.items[0]?.logSource).toBe(
      'photo_voice',
    );
  });

  it('returns null when nothing can be saved and drops impossible unit counts', () => {
    const rows = rowsFrom(result);
    expect(entriesFrom([rows[1]!], opts)).toBeNull();
    const ml = rowsFrom({
      ...result,
      items: [{ ...result.items[0]!, quantity: { grams: 200, unit: 'ml', unitCount: 200 } }],
    });
    expect(entriesFrom(ml, opts)?.items[0]).toMatchObject({
      grams: 200,
      unit: null,
      unitCount: null,
    });
  });

  it('swaps to an alternative, keeps the grams and keeps the old match as an alternative', () => {
    const row = rowsFrom(result)[0]!;
    const swapped = chooseAlternative(row, franskbroed);
    expect(swapped.candidate).toBe(franskbroed);
    expect(swapped.alternatives).toEqual([rugbroed]);
    expect(swapped.amount).toEqual({ grams: 90, unit: null, unitCount: null });
    expect(swapped.needsReview).toBe(false);
    expect(reviewTotals([swapped]).kcal).toBe(234);
  });

  it('turns the amount editor input into grams or unit × count', () => {
    expect(parseDaNumber('1,5')).toBe(1.5);
    expect(parseDaNumber('abc')).toBeNull();
    expect(amountFrom('150', 'g', units)).toEqual({ grams: 150, unit: null, unitCount: null });
    expect(amountFrom('3', 'skive', units)).toEqual({ grams: 135, unit: 'skive', unitCount: 3 });
    expect(amountFrom('0', 'g', units)).toBeNull();
    expect(amountFrom('6000', 'g', units)).toBeNull();
    expect(amountFrom('2', 'kop', units)).toBeNull();
    expect(editorStart({ grams: 90, unit: 'skive', unitCount: 2 }, units)).toEqual({
      unit: 'skive',
      countText: '2',
    });
    expect(editorStart({ grams: 90, unit: 'kop', unitCount: 2 }, units)).toEqual({
      unit: 'g',
      countText: '90',
    });
    expect(convertCount(135, 'g', units)).toBe('135');
    expect(convertCount(100, 'skive', units)).toBe('2');
    expect(stepCount('1', 'skive', 1)).toBe('1,5');
    expect(stepCount('10', 'g', -1)).toBe('10');
  });
});
