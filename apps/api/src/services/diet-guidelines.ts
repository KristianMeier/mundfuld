import { and, eq, gte, lte } from 'drizzle-orm';
import {
  DIET_GUIDELINES,
  DIET_GUIDELINES_MIN_DAYS,
  DIET_GUIDELINE_KEYS,
  type DietGuidelineKey,
  type DietGuidelinesWeek,
  JUICE_MAX_GRAMS_PER_DAY,
  addIsoDays,
  mondayOf,
  round1,
} from '@mundfuld/shared';
import { diaryEntries, foods } from '../db/schema.js';
import type { AppDb } from './food-search.js';

/**
 * Beta "dietGuidelines" (TODO 8.4): FCDB food group → De officielle Kostråd.
 *
 * `foods.category` holds FCDB's Danish food group ("FødevareGruppe", sheet "Food", imported by
 * scripts/import-fcdb.ts). The names below are copied from FCDB v6.1; FoodGroupID in brackets.
 * A few groups mix foods the guidelines treat differently, so single FoodIDs (`foods.source_id`)
 * are moved or left out – each one with its FCDB name. What counts follows the source pages
 * (retrieved 28 Nov 2026):
 *  - "Kartofler, nødder, og tørret frugt fx rosiner, frugt på konserves, svampe og oliven tæller
 *    ikke med i de 600 g om dagen."
 *  - "Et lille glas juice (100 ml) kan tælle med … men kun som 1" → juice capped at 100 g/day.
 *  - "Grønne bønner og grønne ærter regnes ikke som bælgfrugter" → they count as vegetables.
 *    Legumes are the cooked amount ("tilberedt mængde").
 *  - "Alle former for fisk, skaldyr, muslinger og rogn tæller med i de 350 g om ugen."
 *    "Fede fisk er fx sild, makrel, laks og ørred."
 *  - Cheese is counted separately from milk products; cream is not a milk product to count.
 *
 * Not counted anywhere (so a dish never inflates a guideline): composite foods (Færdigretter
 * [128], Pizza [179], Sandwich … [131], Supper [180], Pålægssalater [130], Andre sammensatte
 * fødevarer [127]), drinks, sweets, fats, bread/grain (wholegrain cannot be computed: FCDB's
 * groups don't say how much of a food is wholegrain), eggs (the guideline is in eggs, not grams),
 * plant-based alternatives [168, 169] and everything without an FCDB food group (Open Food Facts).
 */

type Bucket = DietGuidelineKey | 'vegetables' | 'fruit' | 'juice';

/** FCDB food group (exact name) → bucket. vegetables + fruit + juice = vegetablesFruit. */
const GROUP_BUCKET: Readonly<Record<string, Bucket>> = {
  // Vegetables
  'Rod- og knoldgrøntsager': 'vegetables', // [39] minus potatoes, see FOOD_OVERRIDES
  'Blad- og stængelgrøntsager': 'vegetables', // [40]
  'Frugt-grøntsager': 'vegetables', // [41]
  Grøntsagskonserves: 'vegetables', // [46] minus potatoes and mushrooms
  'Frosne grøntsager': 'vegetables', // [192] minus potato products
  'Friske bælgplanter': 'vegetables', // [171] green beans, peas, sprouts – not legumes
  'Frosne bælgplanter': 'vegetables', // [172] peas and green beans; edamame → legumes
  // Fruit (canned fruit [55] and dried fruit [184] do not count)
  Kernefrugt: 'fruit', // [49]
  Stenfrugt: 'fruit', // [50]
  Bærfrugt: 'fruit', // [51]
  Sydfrugt: 'fruit', // [52]
  'Frossen frugt og bær': 'fruit', // [193]
  // Juice (capped per day); fruit juice group [186] only by FoodID, see FOOD_OVERRIDES
  Grøntsagsjuice: 'juice', // [45]
  // Legumes (cooked). Dried, raw pulses [173] are left out: the guideline is the cooked amount.
  'Tilberedte bælgfrugter': 'legumes', // [191]
  'Konserves af bælgplanter': 'legumes', // [174] minus green beans/peas
  // Fish – fatty fish is counted in both 'fish' and 'fattyFish'
  'Mager fisk': 'fish', // [70]
  'Mellemfed fisk': 'fish', // [72]
  'Fed fisk': 'fattyFish', // [73]
  'Skaldyr og produkter heraf': 'fish', // [76]
  'Bløddyr og produkter heraf': 'fish', // [77]
  'Fiskeindmad og rogn': 'fish', // [78]
  Fiskeprodukter: 'fish', // [79] fatty-fish products by FoodID, see FOOD_OVERRIDES
  // Meat – "alle kødtyper", incl. poultry and processed meat
  Oksekød: 'meat', // [58]
  Kalvekød: 'meat', // [59]
  'Grisekød (Svinekød)': 'meat', // [60]
  'Fåre- og lammekød': 'meat', // [61]
  Vildt: 'meat', // [63]
  'Andet kød og ferske kødprodukter': 'meat', // [57]
  'Kogt, røget, saltet eller tørret kød': 'meat', // [64]
  Pålægsvarer: 'meat', // [65]
  'Indmad og andre organer': 'meat', // [66]
  Havpattedyr: 'meat', // [69]
  'Høns og kylling': 'meat', // [81]
  Kalkun: 'meat', // [82]
  Fuglevildt: 'meat', // [83]
  'And og gås': 'meat', // [84]
  // Milk products (cream and crème fraîche left out by FoodID)
  'Usyrnede mælkeprodukter': 'dairy', // [4]
  'Syrnede mælkeprodukter': 'dairy', // [5]
  // Cheese
  'Blød surmælksost': 'cheese', // [12]
  'Fast løbeost': 'cheese', // [13]
  'Blød løbeost': 'cheese', // [14]
  'Halvfast løbeost': 'cheese', // [15]
  Valleost: 'cheese', // [16]
  Smelteost: 'cheese', // [17]
  // Nuts (nut products like marcipan [178] do not count)
  Nødder: 'nuts', // [53]
};

/** FCDB FoodID → bucket (or null = not counted), overriding the food group. */
const FOOD_OVERRIDES: Readonly<Record<string, Bucket | null>> = {
  // Potatoes do not count towards the 600 g.
  '4': null, // Kartoffel, uspec., rå
  '801': null, // Kartoffel, kogt
  '846': null, // Kartoffel, ny (maj til september), rå
  '938': null, // Kartoffel, efterår (oktober til januar), rå
  '946': null, // Kartoffel, gammel (februar - juni), rå
  '691': null, // Kartoffel, konserves
  '1840': null, // Søde kartoffel fritter, dybfrost
  '1841': null, // Kartoffelbåde, dybfrost
  '1842': null, // Halve kartofler, dybfrost
  '1843': null, // Kartoffel spiraler (Curly fries), dybfrost
  '1844': null, // Kartoffel røsti, dybfrost
  '1845': null, // Kartoffel kroketter, dybfrost
  '1846': null, // Steak fries (tykke pommes frites med skræl), dybfrost
  '1847': null, // Pommes frites, bølgeskårne, dybfrost
  // Mushrooms do not count.
  '927': null, // Champignon, konserves
  // Green beans and green peas are vegetables, not legumes.
  '663': 'vegetables', // Voksbønner, konserves
  '680': 'vegetables', // Grønne bønner, konserves
  '1314': 'vegetables', // Grønne ærter, konserves
  // Soybeans are a legume.
  '1806': 'legumes', // Edamamebønner (Sojabønner), pillede, frosne
  // Fruit juice [186]: only pure juice counts (not saft concentrates, nectar or smoothies).
  '194': 'juice', // Æblemost, uspec.
  '1862': 'juice', // Ananasjuice
  '1863': 'juice', // Appelsinjuice
  '1864': 'juice', // Grapefrugtjuice
  '1865': 'juice', // Sveskejuice
  '1866': 'juice', // Æblejuice
  '1867': 'juice', // Blandet frugtjuice
  '1871': 'juice', // Blandet frugt- og grøntsagsjuice
  // Cream is not a milk product to count.
  '152': null, // Fløde 50 %
  '303': null, // Fløde 9 %
  '468': null, // Fløde 13 % (UHT)
  '483': null, // Fløde 13 %
  '662': null, // Fløde 18 %
  '1174': null, // Fløde 38 %, piskefløde
  '146': null, // Creme fraiche 50 %
  '300': null, // Syrnet fløde 9 % (Fraiche 9%)
  '671': null, // Creme fraiche 18 %
  '1181': null, // Creme fraiche 38 %
  // Fish products [79] of the species FCDB puts in "Fed fisk" [73] (laks, makrel, sild, ørred,
  // stenbider, brisling, hellefisk, ål). Fish pâté (Sildepostej) stays plain fish.
  '47': 'fattyFish', // Sild, marineret
  '188': 'fattyFish', // Stenbider, røget
  '896': 'fattyFish', // Hellefisk, gravad
  '917': 'fattyFish', // Sild, paneret, stegt, i lage
  '921': 'fattyFish', // Laks, atlantisk, vild, konserves
  '960': 'fattyFish', // Makrel i tomat, konserves
  '975': 'fattyFish', // Gaffelbidder
  '993': 'fattyFish', // Brisling (sardin), i tomat, konserves
  '998': 'fattyFish', // Laks, atlantisk, vild, koldrøget
  '1002': 'fattyFish', // Hellefisk, røget
  '1024': 'fattyFish', // Sild, marineret, kryddersild
  '1026': 'fattyFish', // Sild, røget
  '1031': 'fattyFish', // Laks, atlantisk, vild, gravad
  '1035': 'fattyFish', // Brisling (ansjovis), marineret, konserves
  '1054': 'fattyFish', // Sild, marineret, i madeirasauce
  '1078': 'fattyFish', // Sild, marineret, i karrysauce
  '1105': 'fattyFish', // Makrel, filet, naturel, konserves
  '1120': 'fattyFish', // Brisling (sardin), i olie, konserves
  '1150': 'fattyFish', // Kippers i olie, konserves
  '1152': 'fattyFish', // Spegesild
  '1220': 'fattyFish', // Makrel, røget
  '1302': 'fattyFish', // Ål, røget
  '1552': 'fattyFish', // Laks, atlantisk, opdræt, koldrøget
  '1553': 'fattyFish', // Laks, atlantisk, opdræt, varmrøget
  '1655': 'fattyFish', // Laks, atlantisk, opdræt, gravad
};

/** Which bucket an FCDB food counts towards, or null. Non-FCDB foods are never mapped. */
export function guidelineBucket(food: {
  source: string;
  sourceId: string;
  category: string | null;
}): Bucket | null {
  if (food.source !== 'fcdb') return null;
  if (Object.hasOwn(FOOD_OVERRIDES, food.sourceId)) return FOOD_OVERRIDES[food.sourceId] ?? null;
  return (food.category !== null && GROUP_BUCKET[food.category]) || null;
}

/** The week (Monday–Sunday) around `date`, compared with the guidelines. */
export async function dietGuidelinesWeek(
  db: AppDb,
  userId: string,
  date: string,
): Promise<DietGuidelinesWeek> {
  const from = mondayOf(date);
  const to = addIsoDays(from, 6);
  const rows = await db
    .select({
      date: diaryEntries.date,
      grams: diaryEntries.grams,
      source: foods.source,
      sourceId: foods.sourceId,
      category: foods.category,
    })
    .from(diaryEntries)
    .innerJoin(foods, eq(foods.id, diaryEntries.foodId))
    .where(
      and(
        eq(diaryEntries.userId, userId),
        gte(diaryEntries.date, from),
        lte(diaryEntries.date, to),
      ),
    );
  return summarizeWeek(from, to, rows);
}

/** Pure part of dietGuidelinesWeek (grams × mapping), exported for tests. */
export function summarizeWeek(
  from: string,
  to: string,
  rows: readonly {
    date: string;
    grams: number;
    source: string;
    sourceId: string;
    category: string | null;
  }[],
): DietGuidelinesWeek {
  const days = new Set(rows.map((r) => r.date));
  const loggedDays = days.size;
  const excluded = { entries: 0, grams: 0 };
  const grams: Record<Bucket, number> = {
    vegetablesFruit: 0,
    vegetables: 0,
    fruit: 0,
    juice: 0,
    legumes: 0,
    fish: 0,
    fattyFish: 0,
    meat: 0,
    dairy: 0,
    cheese: 0,
    nuts: 0,
  };
  const juiceByDay = new Map<string, number>();
  for (const r of rows) {
    if (r.source !== 'fcdb') {
      excluded.entries += 1;
      excluded.grams += r.grams;
      continue;
    }
    const bucket = guidelineBucket(r);
    if (bucket === 'juice') juiceByDay.set(r.date, (juiceByDay.get(r.date) ?? 0) + r.grams);
    else if (bucket) grams[bucket] += r.grams;
  }
  for (const g of juiceByDay.values()) grams.juice += Math.min(g, JUICE_MAX_GRAMS_PER_DAY);
  grams.vegetablesFruit = grams.vegetables + grams.fruit + grams.juice;
  grams.fish += grams.fattyFish; // fatty fish is also fish

  const enough = loggedDays >= DIET_GUIDELINES_MIN_DAYS;
  const perLoggedDay = (g: number) => (loggedDays > 0 ? g / loggedDays : 0);
  return {
    from,
    to,
    loggedDays,
    enough,
    guidelines: enough
      ? DIET_GUIDELINE_KEYS.map((key) => {
          const { amount, per } = DIET_GUIDELINES[key];
          const daily = perLoggedDay(grams[key]);
          return {
            key,
            weekGrams: round1(grams[key]),
            value: Math.round(per === 'day' ? daily : daily * 7),
            amount,
            per,
          };
        })
      : [],
    vegetablesPerDay: enough ? Math.round(perLoggedDay(grams.vegetables)) : null,
    excluded: { entries: excluded.entries, grams: Math.round(excluded.grams) },
  };
}
