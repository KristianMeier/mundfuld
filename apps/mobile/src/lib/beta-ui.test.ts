import {
  factorText,
  invitationLink,
  invitationTokenFrom,
  longDateDa,
  parseServings,
  recipeTotals,
  scaledUnit,
  stepServings,
  suggestionsText,
} from './beta-ui';
import type { ReviewRow } from './review';

const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123456'; // 43 base64url characters

describe('invitation tokens', () => {
  it('builds the web link with the token in the fragment', () => {
    expect(invitationLink(TOKEN)).toBe(`https://www.mundfuld.app/husstand#${TOKEN}`);
  });

  it('reads the token from the web link, the app link and the bare token', () => {
    expect(invitationTokenFrom(`https://www.mundfuld.app/husstand#${TOKEN}`)).toBe(TOKEN);
    expect(invitationTokenFrom(`Vil du? https://www.mundfuld.app/husstand#${TOKEN} `)).toBe(TOKEN);
    expect(invitationTokenFrom(`mundfuld://husstand?t=${TOKEN}`)).toBe(TOKEN);
    expect(invitationTokenFrom(`  ${TOKEN}\n`)).toBe(TOKEN);
  });

  it('rejects anything else', () => {
    expect(invitationTokenFrom('')).toBeNull();
    expect(invitationTokenFrom(null)).toBeNull();
    expect(invitationTokenFrom('https://www.mundfuld.app/husstand#kort')).toBeNull();
    expect(invitationTokenFrom(`${TOKEN}x`)).toBeNull();
  });
});

describe('shared meal portions', () => {
  it('scales household units with the grams', () => {
    expect(scaledUnit({ grams: 90, unit: 'skive', unitCount: 2 }, 135)).toEqual({
      unit: 'skive',
      unitCount: 3,
    });
    expect(scaledUnit({ grams: 90, unit: null, unitCount: null }, 45)).toEqual({
      unit: null,
      unitCount: null,
    });
  });

  it('writes the factors as on the web', () => {
    expect(['0.5', '1', '1.5', '2'].map((f) => factorText(f as '1'))).toEqual(['½', '1', '1½', '2']);
  });
});

describe('recipes', () => {
  it('accepts whole numbers 1–50 only', () => {
    expect(parseServings('4')).toBe(4);
    expect(parseServings('0')).toBeNull();
    expect(parseServings('51')).toBeNull();
    expect(parseServings('2,5')).toBeNull();
    expect(stepServings('1', -1)).toBe('1');
    expect(stepServings('50', 1)).toBe('50');
    expect(stepServings('x', 1)).toBe('5');
  });

  it('divides the matched foods by the servings and ignores rows without a match', () => {
    const rows: ReviewRow[] = [
      {
        key: 'a',
        aiName: 'hakket oksekød',
        candidate: {
          foodId: 'f1',
          name: 'Oksekød, hakket',
          source: 'fcdb',
          score: 1,
          per100g: { kcal: 200, protein: 20, carbs: 0, fat: 13 },
          computed: { kcal: 1000, protein: 100, carbs: 0, fat: 65 },
        },
        alternatives: [],
        amount: { grams: 500, unit: null, unitCount: null },
        needsReview: false,
      },
      {
        key: 'b',
        aiName: 'hemmelig sovs',
        candidate: null,
        alternatives: [],
        amount: { grams: 100, unit: null, unitCount: null },
        needsReview: true,
      },
    ];
    const { total, perServing } = recipeTotals(rows, 4);
    expect(total.kcal).toBe(1000);
    expect(perServing?.kcal).toBe(250);
    expect(perServing?.protein).toBe(25);
    expect(recipeTotals(rows, null).perServing).toBeNull();
  });
});

it('words the protein status and long dates in Danish', () => {
  const base = { date: '2026-11-28', proteinLeft: 30, kcalLeft: 600, suggestions: [] };
  expect(suggestionsText({ ...base, status: 'suggestions' })).toContain('30 g protein');
  expect(suggestionsText({ ...base, status: 'suggestions' })).toContain('600 kcal');
  expect(suggestionsText({ ...base, status: 'no_room' })).toMatch(/ingen kalorier/);
  expect(longDateDa('2026-11-28')).toBe('28. november 2026');
});
