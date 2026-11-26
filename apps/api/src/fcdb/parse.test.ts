import { describe, expect, it } from 'vitest';
import { type Cell, autoSynonym, parseFcdb, parseFoodGroups, round, toNumber } from './parse.js';

// Header layout copied from FCDB_6.1_Dataset.xlsx (Data_Table rows 1-4), trimmed to the
// columns we need plus one "extra" parameter (Vitamin C, ID 64 here is arbitrary).
const ids = ['359', '316', '317', '318', '141', '168', '245', '327', '201', '64'];
const header: Cell[][] = [
  [
    '',
    '',
    '→ParameterNavn',
    'Energi, deklaration (kcal)',
    'Energi, deklaration (kJ)',
    'Protein, deklaration',
    'Tilgængelig kulhydrat, deklaration',
    'Fedt',
    'Kostfibre',
    'Sum sukkerarter',
    'Salt deklaration',
    'Natrium',
    'C-vitamin',
  ],
  [
    '',
    '',
    '→ParameterName',
    'Energy, labelling (kcal)',
    'Energy, labelling (kJ)',
    'Protein, labeling',
    'Available carbohydrate, labelling',
    'Fat',
    'Dietary fibre',
    'Sum of sugars',
    'Salt labelling',
    'Sodium',
    'Vitamin C',
  ],
  [
    '',
    '',
    '→Unit',
    'kcal/100 g',
    'kJ/100g',
    'g/100g',
    'g/100g',
    'g/100g',
    'g/100g',
    'g/100g',
    'g/100g',
    'mg/100g',
    'mg/100g',
  ],
  ['↓FødevareNavn', '↓FoodName', '↓FoodID/→ParameterID', ...ids],
];

// Strawberry values (FoodID 1) as they appear in FCDB 6.1, plus synthetic rows that only
// exercise the fallbacks (no nutrition values are invented for real foods).
const strawberry: Cell[] = [
  'Jordbær, rå',
  'Strawberry, raw',
  1,
  35.2751923076923,
  148.426875,
  0.659855769230769,
  6.06625,
  0.6,
  1.48538461538462,
  null,
  0.0012695,
  null,
  58,
];

describe('parseFcdb', () => {
  it('maps the labelling columns to the core fields', () => {
    const { foods, missing } = parseFcdb([...header, strawberry], new Map([['1', 'Bærfrugt']]));
    expect(foods).toHaveLength(1);
    expect(foods[0]).toMatchObject({
      sourceId: '1',
      nameDa: 'Jordbær, rå',
      nameEn: 'Strawberry, raw',
      category: 'Bærfrugt',
      kcal100g: 35.275,
      protein100g: 0.66,
      carbs100g: 6.066,
      fat100g: 0.6,
      fiber100g: 1.485,
      sugar100g: null,
      salt100g: 0.001,
    });
    expect(missing).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  });

  it('puts non-core parameters in extra, keyed by English name and unit', () => {
    const { foods } = parseFcdb([...header, strawberry], new Map());
    // Empty cells (here: sodium) are left out; kJ is kept even though it is a fallback column.
    expect(foods[0]?.extra).toEqual({
      'Energy, labelling (kJ) [kJ/100g]': 148.4269,
      'Vitamin C [mg/100g]': 58,
    });
  });

  it('derives kcal from kJ and salt from sodium only when the direct value is missing', () => {
    const row: Cell[] = [
      'Testvare',
      'Test food',
      99,
      null,
      418.4,
      1,
      2,
      3,
      null,
      null,
      null,
      400,
      null,
    ];
    const { foods, derived } = parseFcdb([...header, row], new Map());
    expect(foods[0]?.kcal100g).toBe(100);
    expect(foods[0]?.salt100g).toBe(1);
    expect(derived).toEqual({ kcalFromKj: 1, saltFromSodium: 1 });
  });

  it('counts missing core values instead of inventing them', () => {
    const row: Cell[] = [
      'Tom vare',
      null,
      98,
      null,
      null,
      null,
      '',
      'NULL',
      null,
      null,
      null,
      null,
      null,
    ];
    const { foods, missing } = parseFcdb([...header, row], new Map());
    expect(foods[0]).toMatchObject({
      kcal100g: null,
      protein100g: null,
      carbs100g: null,
      fat100g: null,
      salt100g: null,
    });
    expect(missing).toEqual({ kcal: 1, protein: 1, carbs: 1, fat: 1 });
  });

  it('skips rows without FoodID or name', () => {
    const { foods } = parseFcdb([...header, [null, null, null], ['', 'x', 5]], new Map());
    expect(foods).toHaveLength(0);
  });

  it('fails loudly if the layout changes', () => {
    expect(() =>
      parseFcdb([header[0]!, header[1]!, header[2]!, ['a', 'b', 'c']], new Map()),
    ).toThrow(/ParameterID header/);
    const noKcal = header.map((r, i) => (i === 3 ? r.map((c) => (c === '359' ? '999' : c)) : r));
    expect(() => parseFcdb(noKcal, new Map())).toThrow(/359/);
  });
});

describe('parseFoodGroups', () => {
  it('maps FoodID to the Danish food group', () => {
    const sheet: Cell[][] = [
      ['FødevareNavn', 'FoodName', 'FoodID', 'x', 'FødevareGruppe'],
      ['Jordbær, rå', 'Strawberry, raw', 1, '', 'Bærfrugt'],
    ];
    expect(parseFoodGroups(sheet).get('1')).toBe('Bærfrugt');
  });
});

describe('helpers', () => {
  it('toNumber handles numbers, strings, comma decimals and NULL', () => {
    expect(toNumber(1.5)).toBe(1.5);
    expect(toNumber(' 2,5 ')).toBe(2.5);
    expect(toNumber('NULL')).toBeNull();
    expect(toNumber('')).toBeNull();
    expect(toNumber('abc')).toBeNull();
    expect(toNumber(undefined)).toBeNull();
  });

  it('round keeps three decimals by default', () => {
    expect(round(38.4579487179487)).toBe(38.458);
  });

  it('autoSynonym takes the part before the first comma', () => {
    expect(autoSynonym('Rugbrød, fuldkorn, importeret')).toBe('rugbrød');
    expect(autoSynonym('Leverpostej, fedtreduceret')).toBe('leverpostej');
    expect(autoSynonym('Kærnemælk')).toBeNull();
  });
});
