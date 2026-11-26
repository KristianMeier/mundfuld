import type { FoodCandidate, ParseResult } from '@mundfuld/shared';
import {
  amountLabel,
  entriesFrom,
  reviewTotals,
  rowsFrom,
  skippedLabel,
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

const result: ParseResult = {
  aiRequestId: '0b9a8c7d-1e2f-4a3b-8c9d-0e1f2a3b4c5d',
  items: [
    {
      aiName: 'rugbrød',
      quantity: { grams: 90, unit: 'skive', unitCount: 2 },
      aiConfidence: 'high',
      match: rugbroed,
      alternatives: [],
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

const opts = { date: '2026-11-27', meal: 'lunch' as const, aiRequestId: result.aiRequestId };

describe('review helpers', () => {
  it('labels amounts like the web', () => {
    expect(amountLabel({ grams: 90, unit: 'skive', unitCount: 2 })).toBe('2 skiver ≈ 90 g');
    expect(amountLabel({ grams: 45, unit: 'skive', unitCount: 1 })).toBe('1 skive ≈ 45 g');
    expect(amountLabel({ grams: 12.5 })).toBe('12,5 g');
    expect(skippedLabel(result.skipped[0]!)).toMatch(/^Vi har ikke taget 5 kg kartofler med/);
  });

  it('only counts and saves matched rows, with aiRequestId and logSource text', () => {
    const rows = rowsFrom(result);
    expect(unmatchedCount(rows)).toBe(1);
    expect(reviewTotals(rows).kcal).toBe(189);
    expect(entriesFrom(rows, opts)).toEqual({
      ...opts,
      items: [
        { foodId: rugbroed.foodId, grams: 90, unit: 'skive', unitCount: 2, logSource: 'text' },
      ],
    });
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
});
