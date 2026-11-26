/**
 * Pure parsing of the FCDB 6.x workbook (see data/info-about-FCDB-and-OFF.md, section 1).
 * Input is plain cell matrices so this can be unit-tested without Excel or a database.
 *
 * Sheet "Data_Table" layout (1-based rows in Excel, 0-based here):
 *   row 0: Danish parameter names   (col 0-2 are labels)
 *   row 1: English parameter names
 *   row 2: units, e.g. "g/100g"
 *   row 3: col 0 "↓FødevareNavn", col 1 "↓FoodName", col 2 "↓FoodID/→ParameterID", then ParameterIDs
 *   row 4+: one food per row: Danish name, English name, FoodID, values per 100 g
 */

export type Cell = string | number | null | undefined;

/** ParameterIDs chosen for the core fields: the "labelling" (deklaration) values, as approved. */
export const FCDB_PARAM = {
  kcal: '359', // Energi, deklaration (kcal)
  kjLabelling: '316', // Energi, deklaration (kJ) – fallback only
  protein: '317', // Protein, deklaration
  carbs: '318', // Tilgængelig kulhydrat, deklaration
  fat: '141', // Fedt
  fiber: '168', // Kostfibre
  sugar: '245', // Sum sukkerarter
  salt: '327', // Salt deklaration
  sodiumMg: '201', // Natrium (mg) – fallback for salt
} as const;

const CORE_IDS = new Set<string>(Object.values(FCDB_PARAM));
/** Columns stored in their own field; everything else (incl. kJ and sodium) goes to `extra`. */
const STORED_IDS = new Set<string>([
  FCDB_PARAM.kcal,
  FCDB_PARAM.protein,
  FCDB_PARAM.carbs,
  FCDB_PARAM.fat,
  FCDB_PARAM.fiber,
  FCDB_PARAM.sugar,
  FCDB_PARAM.salt,
]);

export type FcdbFood = {
  sourceId: string;
  nameDa: string;
  nameEn: string | null;
  category: string | null;
  kcal100g: number | null;
  protein100g: number | null;
  carbs100g: number | null;
  fat100g: number | null;
  fiber100g: number | null;
  sugar100g: number | null;
  salt100g: number | null;
  /** All other parameters with a value, keyed "English name [unit]". */
  extra: Record<string, number>;
};

export type FcdbParseResult = {
  foods: FcdbFood[];
  missing: { kcal: number; protein: number; carbs: number; fat: number };
  derived: { kcalFromKj: number; saltFromSodium: number };
};

export function toNumber(cell: Cell): number | null {
  if (cell === null || cell === undefined) return null;
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  const t = cell.trim();
  if (t === '' || t.toUpperCase() === 'NULL') return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function toText(cell: Cell): string {
  return cell === null || cell === undefined ? '' : String(cell).trim();
}

/** Keeps stored values tidy without changing them meaningfully (FCDB has up to 15 decimals). */
export function round(n: number, decimals = 3): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function parseFcdb(
  dataTable: Cell[][],
  foodGroupById: Map<string, string>,
): FcdbParseResult {
  const [, enNames = [], units = [], paramIds = []] = dataTable;
  if (toText(paramIds[2]).indexOf('FoodID') === -1) {
    throw new Error(
      'Data_Table row 4 does not look like the ParameterID header (expected "FoodID" in column C)',
    );
  }

  const colById = new Map<string, number>();
  for (let c = 3; c < paramIds.length; c++) {
    const id = toText(paramIds[c]);
    if (id) colById.set(id, c);
  }
  for (const id of CORE_IDS) {
    if (!colById.has(id)) throw new Error(`Data_Table is missing ParameterID ${id}`);
  }
  const col = (id: string) => colById.get(id) as number;

  const result: FcdbParseResult = {
    foods: [],
    missing: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    derived: { kcalFromKj: 0, saltFromSodium: 0 },
  };

  for (const row of dataTable.slice(4)) {
    const sourceId = toText(row[2]);
    const nameDa = toText(row[0]);
    if (!sourceId || !nameDa) continue;

    const value = (id: string) => {
      const n = toNumber(row[col(id)]);
      return n === null ? null : round(n);
    };

    let kcal = value(FCDB_PARAM.kcal);
    if (kcal === null) {
      const kj = value(FCDB_PARAM.kjLabelling);
      if (kj !== null) {
        kcal = round(kj / 4.184);
        result.derived.kcalFromKj++;
      }
    }

    let salt = value(FCDB_PARAM.salt);
    if (salt === null) {
      const sodiumMg = value(FCDB_PARAM.sodiumMg);
      if (sodiumMg !== null) {
        salt = round((sodiumMg * 2.5) / 1000);
        result.derived.saltFromSodium++;
      }
    }

    const extra: Record<string, number> = {};
    for (const [id, c] of colById) {
      if (STORED_IDS.has(id)) continue;
      const n = toNumber(row[c]);
      if (n === null) continue;
      extra[`${toText(enNames[c])} [${toText(units[c])}]`] = round(n, 4);
    }

    const food: FcdbFood = {
      sourceId,
      nameDa,
      nameEn: toText(row[1]) || null,
      category: foodGroupById.get(sourceId) ?? null,
      kcal100g: kcal,
      protein100g: value(FCDB_PARAM.protein),
      carbs100g: value(FCDB_PARAM.carbs),
      fat100g: value(FCDB_PARAM.fat),
      fiber100g: value(FCDB_PARAM.fiber),
      sugar100g: value(FCDB_PARAM.sugar),
      salt100g: salt,
      extra,
    };
    if (food.kcal100g === null) result.missing.kcal++;
    if (food.protein100g === null) result.missing.protein++;
    if (food.carbs100g === null) result.missing.carbs++;
    if (food.fat100g === null) result.missing.fat++;
    result.foods.push(food);
  }
  return result;
}

/** Sheet "Food": FoodID (col C) -> Danish food group (col L "FødevareGruppe"). */
export function parseFoodGroups(foodSheet: Cell[][]): Map<string, string> {
  const header = (foodSheet[0] ?? []).map(toText);
  const idCol = header.indexOf('FoodID');
  const groupCol = header.indexOf('FødevareGruppe');
  if (idCol === -1 || groupCol === -1)
    throw new Error('Food sheet is missing FoodID or FødevareGruppe');
  const map = new Map<string, string>();
  for (const row of foodSheet.slice(1)) {
    const id = toText(row[idCol]);
    const group = toText(row[groupCol]);
    if (id && group) map.set(id, group);
  }
  return map;
}

/**
 * Automatic synonym: the part before the first comma, lowercased
 * ("Rugbrød, fuldkorn, importeret" -> "rugbrød"). None if the name has no comma.
 */
export function autoSynonym(nameDa: string): string | null {
  const i = nameDa.indexOf(',');
  if (i <= 0) return null;
  const head = nameDa.slice(0, i).trim().toLowerCase();
  return head.length >= 2 ? head : null;
}
