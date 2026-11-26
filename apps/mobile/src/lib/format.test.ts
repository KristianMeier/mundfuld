import { resolveApiUrl } from './config';
import { formatDa, formatDayDa, localDateString, localTimeString } from './format';

describe('format', () => {
  it('formats Danish numbers', () => {
    expect(formatDa(1234.56)).toBe('1.234,6');
    expect(formatDa(2000, 0)).toBe('2.000');
    expect(formatDa(0.04)).toBe('0');
    expect(formatDa(-12.5)).toBe('-12,5');
  });

  it('formats local dates and times', () => {
    const d = new Date(2026, 10, 27, 8, 5);
    expect(localDateString(d)).toBe('2026-11-27');
    expect(localTimeString(d)).toBe('2026-11-27T08:05');
    expect(formatDayDa('2026-11-26')).toBe('torsdag 26. nov.');
  });
});

describe('resolveApiUrl', () => {
  it('defaults to production and trims trailing slashes', () => {
    expect(resolveApiUrl(undefined)).toBe('https://www.mundfuld.app');
    expect(resolveApiUrl('  ')).toBe('https://www.mundfuld.app');
    expect(resolveApiUrl('http://192.168.1.20:3000/')).toBe('http://192.168.1.20:3000');
  });
});
