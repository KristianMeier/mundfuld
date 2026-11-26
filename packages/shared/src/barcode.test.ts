import { describe, expect, it } from 'vitest';
import { expandUpcE, normalizeBarcode } from './barcode.js';

describe('normalizeBarcode', () => {
  it('accepts valid EAN-13 codes unchanged', () => {
    expect(normalizeBarcode('5701975303701')).toBe('5701975303701');
    expect(normalizeBarcode('4016241030603')).toBe('4016241030603');
    expect(normalizeBarcode('0000000000000')).toBe('0000000000000');
  });

  it('rejects a wrong check digit', () => {
    expect(normalizeBarcode('5701975303702')).toBeNull();
    expect(normalizeBarcode('96385075')).toBeNull();
  });

  it('accepts EAN-8 unchanged', () => {
    expect(normalizeBarcode('96385074')).toBe('96385074');
  });

  it('pads UPC-A to 13 digits like Open Food Facts', () => {
    expect(normalizeBarcode('036000291452')).toBe('0036000291452');
  });

  it('expands UPC-E to UPC-A', () => {
    expect(expandUpcE('04252614')).toBe('042100005264');
    expect(normalizeBarcode('04252614')).toBe('0042100005264');
  });

  it('ignores spaces and dashes, rejects letters and other lengths', () => {
    expect(normalizeBarcode('5701975 303701')).toBe('5701975303701');
    expect(normalizeBarcode('57019753037O1')).toBeNull();
    expect(normalizeBarcode('123')).toBeNull();
    expect(normalizeBarcode('')).toBeNull();
    expect(normalizeBarcode('12345678901234')).toBeNull();
  });
});
