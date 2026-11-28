import {
  type FoodCandidate,
  InvitationToken,
  type Macros,
  type ProteinSuggestion,
  type ProteinSuggestions,
  RECIPE_SERVINGS_MAX,
  type RecipeParseResult,
  type SharedMealItem,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { PRODUCTION_API_URL } from './config';
import { formatDa, formatDayDa, localDateString } from './format';
import type { ReviewRow } from './review';

/**
 * Pure helpers behind the app's beta screens "whatsMissing", "dietGuidelines", "household"
 * and "recipes" (same rules as the web components, so both apps word and compute alike).
 */

// --- whatsMissing ---------------------------------------------------------------------------

/** The sentence above the protein suggestions (no Claude call – a template, as on web). */
export function suggestionsText(s: ProteinSuggestions): string {
  const t = da.whatsMissing;
  switch (s.status) {
    case 'reached':
      return t.reached;
    case 'no_target':
      return t.noTarget;
    case 'no_room':
      return t.noRoom;
    case 'none':
      return t.none;
    case 'suggestions':
      return t.intro(
        formatDa(s.proteinLeft ?? 0, 0),
        s.kcalLeft === null ? null : formatDa(s.kcalLeft, 0),
      );
  }
}

/** "150 g · 95 kcal · 16,5 g protein · Favorit" */
export function suggestionLine(s: ProteinSuggestion): string {
  const line = da.whatsMissing.item(formatDa(s.grams, 0), formatDa(s.kcal, 0), formatDa(s.protein));
  return s.favorite ? `${line} · ${da.whatsMissing.favorite}` : line;
}

// --- dietGuidelines -------------------------------------------------------------------------

const MONTHS_LONG = [
  'januar',
  'februar',
  'marts',
  'april',
  'maj',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'december',
];

/** "2026-11-28" → "28. november 2026" (no Intl, same in Hermes and Jest). */
export function longDateDa(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d ?? 1}. ${MONTHS_LONG[(m ?? 1) - 1] ?? ''} ${y ?? ''}`;
}

// --- household ------------------------------------------------------------------------------

/**
 * The link to send. It is the web page (it works for everybody, in any browser); the token is
 * in the fragment, so it never reaches a server log. The app opens the same token from
 * `mundfuld://husstand?t=<token>` or when the link is pasted under Indstillinger → Husstand.
 */
export function invitationLink(token: string): string {
  return `${PRODUCTION_API_URL}/husstand#${token}`;
}

/**
 * The token from whatever the user pasted or opened: the web link (`…/husstand#<token>`), the
 * app link (`mundfuld://husstand?t=<token>`) or the bare token. Null when there is none.
 */
export function invitationTokenFrom(text: string | null | undefined): string | null {
  const s = (text ?? '').trim();
  if (!s) return null;
  const candidates = [
    /#([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/.exec(s)?.[1],
    /[?&]t=([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/.exec(s)?.[1],
    s,
  ];
  for (const c of candidates) {
    if (c && InvitationToken.safeParse(c).success) return c;
  }
  return null;
}

/** "Udløber fredag 4. dec." from an ISO timestamp, in the phone's local time zone. */
export function expiryDay(iso: string): string {
  return formatDayDa(localDateString(new Date(iso)));
}

/** The portion buttons on a shared meal: ½ · 1 · 1½ · 2×. */
export const PORTION_FACTORS = ['0.5', '1', '1.5', '2'] as const;
export type PortionFactor = (typeof PORTION_FACTORS)[number];

export function factorText(f: PortionFactor): string {
  return f === '0.5' ? '½' : f === '1.5' ? '1½' : f;
}

/** unitCount scaled with the grams (e.g. 2 skiver → 3 skiver at 1½), or no unit at all. */
export function scaledUnit(
  item: Pick<SharedMealItem, 'grams' | 'unit' | 'unitCount'>,
  grams: number,
): { unit: string | null; unitCount: number | null } {
  if (!item.unit || item.unitCount === null || item.grams <= 0) {
    return { unit: null, unitCount: null };
  }
  const count = Math.round(((item.unitCount * grams) / item.grams) * 100) / 100;
  return count > 0 && count <= 100
    ? { unit: item.unit, unitCount: count }
    : { unit: null, unitCount: null };
}

/** The receiver's own portion of one item: on/off and grams (null = not a valid number). */
export type Portion = { on: boolean; grams: number | null };

/** kcal + protein of the chosen items (preview; the server computes again when saving). */
export function portionTotals(
  items: readonly SharedMealItem[],
  portion: (item: SharedMealItem) => Portion,
): Macros {
  return sumMacros(
    items
      .filter((i) => portion(i).on)
      .map((i) => nutritionForGrams(i.per100g, portion(i).grams ?? 0)),
  );
}

// --- recipes --------------------------------------------------------------------------------

/** The review rows for a parsed recipe (amounts for the WHOLE recipe). */
export function recipeRows(result: RecipeParseResult): ReviewRow[] {
  return result.items.map((item, i) => ({
    key: `${result.aiRequestId}-${i}`,
    aiName: item.aiName,
    candidate: item.match,
    alternatives: item.alternatives,
    amount: {
      grams: item.quantity.grams,
      unit: item.quantity.unit ?? null,
      unitCount: item.quantity.unitCount ?? null,
    },
    needsReview: item.needsReview,
  }));
}

/** "4" → 4; anything but a whole number 1–50 → null. */
export function parseServings(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= RECIPE_SERVINGS_MAX ? n : null;
}

export function stepServings(text: string, direction: 1 | -1): string {
  const n = parseServings(text) ?? 4;
  return String(Math.min(RECIPE_SERVINGS_MAX, Math.max(1, n + direction)));
}

type Matched = ReviewRow & { candidate: FoodCandidate };

export function matchedRows(rows: readonly ReviewRow[]): Matched[] {
  return rows.filter((r): r is Matched => r.candidate !== null);
}

/** Whole recipe and one serving, from the matched foods' per-100 g values. */
export function recipeTotals(
  rows: readonly ReviewRow[],
  servings: number | null,
): { total: Macros; perServing: Macros | null } {
  const matched = matchedRows(rows);
  const total = sumMacros(matched.map((r) => nutritionForGrams(r.candidate.per100g, r.amount.grams)));
  if (servings === null || matched.length === 0) return { total, perServing: null };
  return {
    total,
    perServing: {
      kcal: total.kcal / servings,
      protein: total.protein / servings,
      carbs: total.carbs / servings,
      fat: total.fat / servings,
    },
  };
}
