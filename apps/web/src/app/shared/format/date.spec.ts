import { addDays, formatDayDa, isValidDateString, localDateString } from './date';

describe('date helpers', () => {
  it('formats a local date as YYYY-MM-DD', () => {
    expect(localDateString(new Date(2026, 10, 26, 23, 59))).toBe('2026-11-26');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30'); // DST change in Denmark
  });

  it('formats Danish day names', () => {
    expect(formatDayDa('2026-11-26')).toBe('torsdag 26. nov.');
  });

  it('validates date strings', () => {
    expect(isValidDateString('2026-11-26')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('i dag')).toBe(false);
    expect(isValidDateString(null)).toBe(false);
  });
});
