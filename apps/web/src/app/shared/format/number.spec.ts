import { DaNumberPipe, formatDa, parseDaNumber } from './number';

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
