import type { LogSource, Meal } from '@mundfuld/shared';

/**
 * The demo diary (SPEC.md F12): 14 days of everyday Danish meals. Every food is a REAL FCDB
 * food, referenced by its FCDB FoodID; `name` is the exact FCDB name (checked by a test against
 * real FCDB rows in test/fixtures/demo-foods.json). Only foods and amounts live here – the
 * nutrition is always computed by the server from the foods table (never invented).
 */
export type DemoFood = { id: string; name: string };

export const DEMO_FOODS = {
  havregryn: { id: '59', name: 'Havregryn, uspec.' },
  letmaelk: { id: '33', name: 'Letmælk, konventionel (ikke-økologisk)' },
  banan: { id: '3', name: 'Banan, rå' },
  kaffe: { id: '142', name: 'Kaffe, drikkeklar' },
  te: { id: '115', name: 'Te, drikkeklar, uspec.' },
  rugbroed: { id: '1671', name: 'Rugbrød, fuldkorn, industrifremstillet' },
  smoer: { id: '1052', name: 'Smør, saltet' },
  ost: { id: '148', name: 'Ost, fast, 45+, alle typer' },
  skyr: { id: '1693', name: 'Skyr, 0.2 % fedt' },
  muesli: { id: '396', name: 'Müsli, uspec.' },
  aeble: { id: '2', name: 'Æble, uspec., råt' },
  roeraeg: { id: '1668', name: 'Æg, høne, røræg, industrifremstillet' },
  franskbroed: { id: '861', name: 'Franskbrød' },
  appelsinjuice: { id: '1863', name: 'Appelsinjuice' },
  leverpostej: { id: '1010', name: 'Leverpostej' },
  rullepoelse: { id: '1158', name: 'Rullepølse, pålæg' },
  agurk: { id: '388', name: 'Agurk, rå' },
  aeg: { id: '1664', name: 'Æg, høne, skrabehøns, rå' },
  makrelTomat: { id: '960', name: 'Makrel i tomat, konserves' },
  hoensesalat: { id: '1942', name: 'Hønsesalat' },
  tomat: { id: '52', name: 'Tomat, uspec., rå' },
  pasta: { id: '1296', name: 'Pasta, kogt' },
  koedboller: { id: '597', name: 'Kødboller, uspec.' },
  peberfrugt: { id: '38', name: 'Peberfrugt, rød, rå' },
  grovbolle: { id: '1014', name: 'Grovbolle' },
  skinke: { id: '1021', name: 'Skinke, røget, kogt' },
  gulerod: { id: '24', name: 'Gulerod, uspec., rå' },
  kartofler: { id: '801', name: 'Kartoffel, kogt' },
  roedkaal: { id: '629', name: 'Rødkål, konserves' },
  kylling: { id: '1091', name: 'Kylling, kød og skind, grillstegt' },
  ris: { id: '1973', name: 'Ris, kogte' },
  broccoli: { id: '914', name: 'Broccoli, kogt' },
  laks: { id: '1658', name: 'Laks, atlantisk, opdræt, rå' },
  iceberg: { id: '479', name: 'Salat, Iceberg, rå' },
  hakketOkse: { id: '1611', name: 'Oksekød, hakket, 5-10% fedt, rå' },
  loeg: { id: '716', name: 'Løg, rå' },
  torsk: { id: '727', name: 'Torsk, filet, stegt' },
  remoulade: { id: '1968', name: 'Remoulade' },
  pizza: { id: '1646', name: 'Pizza med tomat og ost, fastfood' },
  chokolade: { id: '675', name: 'Chokolade, fløde' },
  kanelsnegl: { id: '279', name: 'Wienerbrød, kanelsnegl' },
  yoghurt: { id: '12', name: 'Yoghurt naturel, sødmælk' },
  pilsner: { id: '1905', name: 'Pilsner, almindelig, 4-5 % vol.' },
  peanuts: { id: '864', name: 'Peanuts, (jordnød, ristet og saltet)' },
  paere: { id: '9', name: 'Pære, rå' },
  appelsin: { id: '70', name: 'Appelsin, rå' },
  mariekiks: { id: '967', name: 'Kiks, Marie' },
} as const satisfies Record<string, DemoFood>;

type FoodKey = keyof typeof DEMO_FOODS;

/** One planned item. With a unit, grams = unitCount × the unit's grams and is never scaled. */
export type DemoItem = {
  food: FoodKey;
  grams: number;
  unit?: string;
  unitCount?: number;
};

const F = (food: FoodKey, grams: number, unit?: string, unitCount?: number): DemoItem => ({
  food,
  grams,
  ...(unit ? { unit, unitCount: unitCount ?? 1 } : {}),
});

// Unit grams match data/portion-units.da.csv (skive rugbrød 45, skive franskbrød 30, stk æg 60,
// kop 250, glas 200).
const BREAKFASTS: DemoItem[][] = [
  [F('havregryn', 70), F('letmaelk', 200, 'glas', 1), F('banan', 120), F('kaffe', 250, 'kop', 1)],
  [F('rugbroed', 90, 'skive', 2), F('smoer', 10), F('ost', 30), F('kaffe', 250, 'kop', 1)],
  [F('skyr', 250), F('muesli', 40), F('aeble', 150)],
];
const WEEKEND_BREAKFAST: DemoItem[] = [
  F('roeraeg', 120),
  F('franskbroed', 60, 'skive', 2),
  F('smoer', 10),
  F('appelsinjuice', 200, 'glas', 1),
  F('kaffe', 500, 'kop', 2),
];
const LUNCHES: DemoItem[][] = [
  [
    F('rugbroed', 135, 'skive', 3),
    F('smoer', 10),
    F('leverpostej', 40),
    F('agurk', 30),
    F('rullepoelse', 20),
    F('aeble', 150),
  ],
  [
    F('rugbroed', 135, 'skive', 3),
    F('makrelTomat', 60),
    F('hoensesalat', 40),
    F('tomat', 50),
    F('paere', 150),
  ],
  [F('pasta', 250), F('koedboller', 150), F('peberfrugt', 60)],
  [F('grovbolle', 140), F('smoer', 10), F('ost', 30), F('skinke', 25), F('gulerod', 80)],
  [
    F('rugbroed', 135, 'skive', 3),
    F('aeg', 60, 'stk', 1),
    F('leverpostej', 30),
    F('tomat', 50),
    F('banan', 120),
  ],
];
const DINNERS: DemoItem[][] = [
  [F('koedboller', 220), F('kartofler', 300), F('smoer', 15), F('roedkaal', 80)],
  [F('kylling', 220), F('ris', 250), F('broccoli', 120)],
  [F('laks', 180), F('kartofler', 300), F('iceberg', 50), F('gulerod', 60)],
  [F('pasta', 300), F('hakketOkse', 150), F('tomat', 100), F('loeg', 50)],
  [F('torsk', 200), F('kartofler', 300), F('remoulade', 40), F('broccoli', 100)],
];
const SATURDAY_DINNER: DemoItem[] = [F('pizza', 350)];
const SNACKS: DemoItem[][] = [
  [F('aeble', 150)],
  [F('banan', 120), F('chokolade', 25)],
  [F('kanelsnegl', 90), F('kaffe', 250, 'kop', 1)],
  [F('yoghurt', 150), F('paere', 150)],
  [F('mariekiks', 30), F('te', 250, 'kop', 1)],
  [F('appelsin', 150), F('peanuts', 30)],
];
const WEEKEND_SNACK: DemoItem[] = [F('pilsner', 330), F('peanuts', 40)];

/** Portion variation so the days don't look copied (applies to items without a unit). */
const SCALE = [1, 0.9, 1.1, 1, 1.15, 0.95, 1.05];

/** How each meal was "logged" in the demo, so the diary looks like real use. */
const SOURCES: Record<Meal, LogSource[]> = {
  breakfast: ['voice', 'repeat', 'search'],
  lunch: ['photo_voice', 'voice', 'text', 'photo'],
  dinner: ['photo', 'photo_voice', 'voice'],
  snack: ['search', 'barcode', 'voice'],
};

export type PlannedEntry = DemoItem & { meal: Meal; logSource: LogSource };

/**
 * The entries for one demo day. `daysAgo` 0 = today (only breakfast and lunch, so the visitor
 * sees a day in progress with kcal left), `weekday` 0 = Sunday … 6 = Saturday.
 */
export function demoDay(daysAgo: number, weekday: number): PlannedEntry[] {
  const i = daysAgo;
  const weekend = weekday === 0 || weekday === 6;
  const pick = <T>(list: readonly T[], offset = 0): T => list[(i + offset) % list.length] as T;
  const scale = pick(SCALE);

  const meals: [Meal, DemoItem[]][] = [
    ['breakfast', weekend ? WEEKEND_BREAKFAST : pick(BREAKFASTS)],
    ['lunch', pick(LUNCHES, 1)],
  ];
  if (daysAgo > 0) {
    meals.push(['dinner', weekday === 6 ? SATURDAY_DINNER : pick(DINNERS, 2)]);
    // Friday/Saturday evening: a beer and peanuts instead of a second snack.
    const extra =
      weekday === 5 || weekday === 6 ? WEEKEND_SNACK : i % 2 === 0 ? pick(SNACKS, 5) : [];
    meals.push(['snack', [...pick(SNACKS, 3), ...extra]]);
    // A day where lunch was forgotten – real diaries have gaps.
    if (daysAgo === 9) meals.splice(1, 1);
  }

  return meals.flatMap(([meal, items]) => {
    const logSource = pick(SOURCES[meal]);
    return items.map((item) => ({
      ...item,
      grams: item.unit ? item.grams : Math.max(5, Math.round((item.grams * scale) / 5) * 5),
      meal,
      logSource,
    }));
  });
}

/** Every FCDB FoodID the demo uses. */
export const DEMO_FOOD_IDS: string[] = Object.values(DEMO_FOODS).map((f) => f.id);

/**
 * Demo activities (beta "garmin", SPEC.md 15.1) so the feature can be seen without a watch.
 * Stored with source 'demo' and shown like activities from a .FIT file. The numbers are typical
 * watch readings for an adult (total calories as a Garmin session reports them), not computed
 * for anyone – the demo user has no body data, and Mundfuld never estimates burn.
 * `sport` uses the FIT SDK's enum names, like a real file. `utc` = start time of day (UTC).
 */
export type DemoActivity = {
  daysAgo: number;
  sport: string;
  utc: string;
  durationMin: number;
  kcal: number;
};

export const DEMO_ACTIVITIES: readonly DemoActivity[] = [
  { daysAgo: 0, sport: 'running', utc: '06:10', durationMin: 42, kcal: 455 },
  { daysAgo: 1, sport: 'walking', utc: '16:40', durationMin: 35, kcal: 160 },
  { daysAgo: 2, sport: 'cycling', utc: '15:30', durationMin: 58, kcal: 520 },
  { daysAgo: 4, sport: 'training', utc: '17:00', durationMin: 50, kcal: 285 },
  { daysAgo: 5, sport: 'running', utc: '06:20', durationMin: 38, kcal: 410 },
  { daysAgo: 7, sport: 'hiking', utc: '09:30', durationMin: 95, kcal: 610 },
  { daysAgo: 8, sport: 'swimming', utc: '17:15', durationMin: 40, kcal: 350 },
  { daysAgo: 8, sport: 'walking', utc: '11:45', durationMin: 25, kcal: 110 },
  { daysAgo: 11, sport: 'cycling', utc: '15:00', durationMin: 72, kcal: 640 },
  { daysAgo: 12, sport: 'running', utc: '06:05', durationMin: 45, kcal: 490 },
];
