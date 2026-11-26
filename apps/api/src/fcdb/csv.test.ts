import { describe, expect, it } from 'vitest';
import { parseSemicolonCsv } from './csv.js';

describe('parseSemicolonCsv', () => {
  it('reads rows by header and ignores comments and blank lines', () => {
    const text = '# comment\nunit;grams;food_id\n\nspsk;15;\r\nskive;45;1203\n';
    expect(parseSemicolonCsv(text)).toEqual([
      { unit: 'spsk', grams: '15', food_id: '' },
      { unit: 'skive', grams: '45', food_id: '1203' },
    ]);
  });

  it('keeps commas inside fields', () => {
    expect(parseSemicolonCsv('synonym;fcdb_name\nrugbrød;Rugbrød, fuldkorn')[0]).toEqual({
      synonym: 'rugbrød',
      fcdb_name: 'Rugbrød, fuldkorn',
    });
  });

  it('rejects rows with the wrong number of fields', () => {
    expect(() => parseSemicolonCsv('a;b\n1;2;3')).toThrow(/expected 2 fields/);
  });
});
