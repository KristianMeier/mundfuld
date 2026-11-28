import {
  DaNumberPipe,
  NutrientGramsPipe,
  formatDa,
  formatNutrientGrams,
  parseDaNumber,
} from './number';

describe('formatDa', () => {
  it('uses a dot for thousands and a comma for decimals', () => {
    expect(formatDa(1234)).toBe('1.234');
    expect(formatDa(12.5, 1)).toBe('12,5');
    expect(formatDa(12.46, 1)).toBe('12,5');
  });
});

describe('parseDaNumber', () => {
  it('accepts Danish and English decimals', () => {
    expect(parseDaNumber('82,5')).toBe(82.5);
    expect(parseDaNumber(' 82.5 ')).toBe(82.5);
    expect(parseDaNumber('180')).toBe(180);
    expect(parseDaNumber(75)).toBe(75);
  });

  it('rejects garbage', () => {
    expect(parseDaNumber('')).toBeNull();
    expect(parseDaNumber('abc')).toBeNull();
    expect(parseDaNumber('1,2,3')).toBeNull();
    expect(parseDaNumber(null)).toBeNull();
  });
});

describe('DaNumberPipe', () => {
  it('shows a dash for missing values', () => {
    const pipe = new DaNumberPipe();
    expect(pipe.transform(null)).toBe('–');
    expect(pipe.transform(2275)).toBe('2.275');
  });
});

describe('formatNutrientGrams', () => {
  it('keeps two decimals below 1 g and one decimal above', () => {
    expect(formatNutrientGrams(0.15)).toBe('0,15');
    expect(formatNutrientGrams(0.104)).toBe('0,1');
    expect(formatNutrientGrams(0)).toBe('0');
    expect(formatNutrientGrams(1.25)).toBe('1,3');
    expect(formatNutrientGrams(11.04)).toBe('11');
  });

  it('shows "–" for a missing value in the pipe', () => {
    expect(new NutrientGramsPipe().transform(null)).toBe('–');
    expect(new NutrientGramsPipe().transform(0.15)).toBe('0,15');
  });
});
