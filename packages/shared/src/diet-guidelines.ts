import * as z from 'zod/mini';
import { IsoDate } from './diary.js';

/**
 * Beta "dietGuidelines" (TODO 8.4): the week compared with De officielle Kostråd.
 *
 * The amounts below are copied from Fødevarestyrelsen's pages "De officielle Kostråd"
 * (the overview calls them "De officielle Kostråd 2026"), retrieved 28 November 2026 and
 * approved by Kristian (docs/decisions/beta-features.md, section 8.4). They apply to adults in
 * the target group "Kostråd til 2-70 årige" (18–70 years). Do not change a number without a
 * new look at the source – and never add an amount that is not on these pages.
 *
 * Which FCDB food groups count towards which guideline is decided on the server
 * (apps/api/src/services/diet-guidelines.ts), because only the server knows the food groups.
 */
export const DIET_GUIDELINES_SOURCE = {
  publisher: 'Fødevarestyrelsen',
  title: 'De officielle Kostråd 2026',
  url: 'https://foedevarestyrelsen.dk/kost-og-foedevarer/alt-om-mad/de-officielle-kostraad',
  retrieved: '2026-11-28',
} as const;

const BASE =
  'https://www.foedevarestyrelsen.dk/kost-og-foedevarer/alt-om-mad/de-officielle-kostraad/kostraad-til-dig/om-de-officielle-kostraad';

/** Guidelines we compute from FCDB food groups, in display order. */
export const DIET_GUIDELINE_KEYS = [
  'vegetablesFruit',
  'legumes',
  'fish',
  'fattyFish',
  'meat',
  'dairy',
  'cheese',
  'nuts',
] as const;
export type DietGuidelineKey = (typeof DIET_GUIDELINE_KEYS)[number];

/** Guidelines FCDB's food groups cannot answer: shown with the text only, never a bar. */
export const DIET_GUIDELINE_NOT_COMPUTABLE = ['wholegrain'] as const;
export type DietGuidelineNotComputable = (typeof DIET_GUIDELINE_NOT_COMPUTABLE)[number];

export type DietGuidelineAmount = {
  /** Grams per `per`. Milk products are given in ml on the page; we compare grams ≈ ml. */
  amount: number;
  per: 'day' | 'week';
  /** The page's own wording (shortened), shown next to the bar. */
  quote: string;
  sourceUrl: string;
};

/**
 * The approved amounts. Where the source gives a range (milk: 250–350 ml, of which ca. 250 ml
 * for 18–70-year-olds), the adult figure is used.
 */
export const DIET_GUIDELINES: Record<DietGuidelineKey, DietGuidelineAmount> = {
  vegetablesFruit: {
    amount: 600,
    per: 'day',
    quote: 'Spis 600 g grøntsager og frugter om dagen. Mindst halvdelen skal være grøntsager.',
    sourceUrl: `${BASE}/spis-flere-groentsager-og-frugter`,
  },
  legumes: {
    amount: 100,
    per: 'day',
    quote: 'Ca. 100 g bælgfrugter om dagen (tilberedt mængde) ud over de 600 g.',
    sourceUrl: `${BASE}/spis-mindre-koed-vaelg-baelgfrugter-og-fisk`,
  },
  fish: {
    amount: 350,
    per: 'week',
    quote: 'Spis 350 g fisk om ugen. Alle former for fisk, skaldyr, muslinger og rogn tæller med.',
    sourceUrl: `${BASE}/spis-mindre-koed-vaelg-baelgfrugter-og-fisk`,
  },
  fattyFish: {
    amount: 200,
    per: 'week',
    quote: 'Heraf 200 g fede fisk, fx sild, makrel, laks og ørred.',
    sourceUrl: `${BASE}/spis-mindre-koed-vaelg-baelgfrugter-og-fisk`,
  },
  meat: {
    amount: 350,
    per: 'week',
    quote: 'Ca. 350 g kød om ugen er tilpas.',
    sourceUrl: `${BASE}/spis-mindre-koed-vaelg-baelgfrugter-og-fisk`,
  },
  dairy: {
    amount: 250,
    per: 'day',
    quote: '250–350 ml mælk eller mælkeprodukt om dagen – for 18–70-årige i alt ca. 250 ml.',
    sourceUrl: `${BASE}/vaelg-planteolier-og-magre-mejeriprodukter`,
  },
  cheese: {
    amount: 20,
    per: 'day',
    quote: 'Ca. 20 g ost (1 skive) om dagen.',
    sourceUrl: `${BASE}/vaelg-planteolier-og-magre-mejeriprodukter`,
  },
  nuts: {
    amount: 30,
    per: 'day',
    quote: 'Ca. 30 g nødder om dagen.',
    sourceUrl: `${BASE}/spis-mindre-koed-vaelg-baelgfrugter-og-fisk`,
  },
};

export const DIET_GUIDELINES_NOT_COMPUTABLE_INFO: Record<
  DietGuidelineNotComputable,
  { quote: string; sourceUrl: string }
> = {
  wholegrain: {
    quote: 'Spis 90 g fuldkorn om dagen og gerne mere.',
    sourceUrl: `${BASE}/spis-mad-med-fuldkorn`,
  },
};

/**
 * "Et lille glas juice (100 ml) kan tælle med som 1 af de '6 om dagen', men kun som 1" –
 * so juice adds at most 100 g per day to vegetablesFruit.
 */
export const JUICE_MAX_GRAMS_PER_DAY = 100;

/** The view says something only from this many logged days in the week (TODO 8.4). */
export const DIET_GUIDELINES_MIN_DAYS = 4;

/** GET /api/diet-guidelines?week=YYYY-MM-DD (any day in the week; Monday–Sunday is used). */
export const DietGuidelinesQuery = z.object({ week: IsoDate });
export type DietGuidelinesQuery = z.infer<typeof DietGuidelinesQuery>;

export const DietGuidelineResult = z.object({
  key: z.enum(DIET_GUIDELINE_KEYS),
  /** Logged grams of the mapped FCDB food groups over the week (juice already capped). */
  weekGrams: z.number(),
  /**
   * The amount compared with the guideline, in its own unit: grams per logged day for a daily
   * guideline, or grams per logged day × 7 for a weekly one (an estimate for a whole week).
   */
  value: z.number(),
  amount: z.number(),
  per: z.enum(['day', 'week']),
});
export type DietGuidelineResult = z.infer<typeof DietGuidelineResult>;

export const DietGuidelinesWeek = z.object({
  from: z.string(),
  to: z.string(),
  /** Days with at least one diary entry. */
  loggedDays: z.number(),
  /** loggedDays >= DIET_GUIDELINES_MIN_DAYS. Below that, `guidelines` is empty. */
  enough: z.boolean(),
  guidelines: z.array(DietGuidelineResult),
  /** Vegetables alone, grams per logged day (part of vegetablesFruit; "mindst halvdelen"). */
  vegetablesPerDay: z.nullable(z.number()),
  /** Entries left out because the food has no FCDB food group (Open Food Facts, custom). */
  excluded: z.object({ entries: z.number(), grams: z.number() }),
});
export type DietGuidelinesWeek = z.infer<typeof DietGuidelinesWeek>;

/** Share of the guideline amount, 0–1 (capped), for a neutral bar. */
export function guidelineShare(r: Pick<DietGuidelineResult, 'value' | 'amount'>): number {
  return r.amount > 0 ? Math.min(1, Math.max(0, r.value / r.amount)) : 0;
}
