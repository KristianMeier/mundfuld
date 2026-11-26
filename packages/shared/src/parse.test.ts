import { describe, expect, it } from 'vitest';
import {
  NewEntriesInput,
  ParseFormFields,
  ParseRequest,
  ParseResult,
  ParseToolInput,
  needsReview,
} from './index.js';

describe('ParseRequest', () => {
  it('trims text and accepts an optional meal', () => {
    expect(
      ParseRequest.parse({ text: '  to rugbrød  ', localTime: '2026-11-26T12:40', meal: 'lunch' }),
    ).toEqual({ text: 'to rugbrød', localTime: '2026-11-26T12:40', meal: 'lunch' });
  });

  it('rejects empty or too long text and bad times', () => {
    const ok = { text: 'kaffe', localTime: '2026-11-26T08:00' };
    expect(ParseRequest.safeParse({ ...ok, text: '   ' }).success).toBe(false);
    expect(ParseRequest.safeParse({ ...ok, text: 'x'.repeat(1001) }).success).toBe(false);
    expect(ParseRequest.safeParse({ ...ok, localTime: '26/11 08:00' }).success).toBe(false);
    expect(ParseRequest.safeParse({ ...ok, localTime: '2026-13-40T08:00' }).success).toBe(false);
    expect(ParseRequest.safeParse({ ...ok, meal: 'brunch' }).success).toBe(false);
    expect(ParseRequest.safeParse(ok).success).toBe(true);
  });

  it('accepts an optional aiRequestId (uuid) from /transcribe', () => {
    const ok = { text: 'kaffe', localTime: '2026-11-26T08:00' };
    const id = '44444444-4444-4444-8444-444444444444';
    expect(ParseRequest.parse({ ...ok, aiRequestId: id }).aiRequestId).toBe(id);
    expect(ParseRequest.safeParse({ ...ok, aiRequestId: 'abc' }).success).toBe(false);
  });
});

describe('ParseFormFields', () => {
  it('allows a missing or empty text (audio carries the words)', () => {
    expect(ParseFormFields.parse({ localTime: '2026-11-26T08:00' })).toEqual({
      localTime: '2026-11-26T08:00',
    });
    expect(ParseFormFields.parse({ text: '  ', localTime: '2026-11-26T08:00' }).text).toBe('');
    expect(
      ParseFormFields.safeParse({ text: 'x'.repeat(1001), localTime: '2026-11-26T08:00' }).success,
    ).toBe(false);
  });
});

describe('ParseToolInput', () => {
  const item = { name_da: 'rugbrød', grams: 90, unit: 'skive', unit_count: 2, confidence: 'high' };

  it('accepts the report_food_items shape and strips unknown fields such as kcal', () => {
    const parsed = ParseToolInput.parse({
      items: [{ ...item, kcal: 400, protein: 12 }],
      note: null,
      calories_total: 400,
    });
    expect(parsed.items[0]).toEqual(item);
    expect(parsed).not.toHaveProperty('calories_total');
    expect(parsed.items[0]).not.toHaveProperty('kcal');
  });

  it('rejects unknown units, confidences and missing names', () => {
    expect(ParseToolInput.safeParse({ items: [{ ...item, unit: 'bakke' }] }).success).toBe(false);
    expect(ParseToolInput.safeParse({ items: [{ ...item, confidence: 'sure' }] }).success).toBe(
      false,
    );
    expect(ParseToolInput.safeParse({ items: [{ ...item, name_da: '' }] }).success).toBe(false);
    expect(ParseToolInput.safeParse({ items: 'rugbrød' }).success).toBe(false);
  });

  it('does not fail the whole answer on an odd number ("200 ml" as unit_count 200)', () => {
    expect(
      ParseToolInput.safeParse({ items: [{ ...item, unit: 'ml', unit_count: 200, grams: 200 }] })
        .success,
    ).toBe(true);
  });

  it('allows an empty list with a reason', () => {
    expect(
      ParseToolInput.parse({ items: [], no_food_reason: 'Der er ingen mad i teksten.' }).items,
    ).toEqual([]);
  });
});

describe('needsReview', () => {
  it('flags low confidence, no match and low scores', () => {
    expect(needsReview('high', 0.9)).toBe(false);
    expect(needsReview('medium', 0.45)).toBe(false);
    expect(needsReview('high', 0.44)).toBe(true);
    expect(needsReview('low', 1)).toBe(true);
    expect(needsReview('high', null)).toBe(true);
  });
});

describe('NewEntriesInput.aiRequestId', () => {
  const base = {
    date: '2026-11-26',
    meal: 'lunch',
    items: [{ foodId: '11111111-1111-4111-8111-111111111111', grams: 90, logSource: 'text' }],
  };

  it('is optional and must be a uuid', () => {
    expect(NewEntriesInput.safeParse(base).success).toBe(true);
    expect(
      NewEntriesInput.safeParse({ ...base, aiRequestId: '22222222-2222-4222-8222-222222222222' })
        .success,
    ).toBe(true);
    expect(NewEntriesInput.safeParse({ ...base, aiRequestId: 'abc' }).success).toBe(false);
  });
});

describe('ParseResult.skipped', () => {
  const base = { aiRequestId: 'a', items: [] };
  it('lists items left out because of their grams', () => {
    const skipped = [{ aiName: 'kartofler', grams: 5000, reason: 'grams_out_of_range' }];
    expect(ParseResult.safeParse({ ...base, skipped }).success).toBe(true);
    expect(ParseResult.safeParse(base).success).toBe(false);
    expect(
      ParseResult.safeParse({ ...base, skipped: [{ ...skipped[0], reason: 'other' }] }).success,
    ).toBe(false);
  });
});
