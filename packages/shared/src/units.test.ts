import { describe, expect, it } from 'vitest';
import { isToppingSlice } from './units.js';

describe('isToppingSlice', () => {
  it('is true for "skive" on toppings such as leverpostej', () => {
    expect(isToppingSlice('skive', 'Pålægsvarer')).toBe(true);
    expect(isToppingSlice('skive', 'Pålægssalater')).toBe(true);
    expect(isToppingSlice('skive', 'Smør')).toBe(true);
  });

  it('keeps bread, cheese, unknown categories and other units as they are', () => {
    expect(isToppingSlice('skive', 'Brød')).toBe(false);
    expect(isToppingSlice('skive', 'Fast løbeost')).toBe(false);
    expect(isToppingSlice('skive', null)).toBe(false);
    expect(isToppingSlice('skive', undefined)).toBe(false);
    expect(isToppingSlice('stk', 'Pålægsvarer')).toBe(false);
    expect(isToppingSlice(null, 'Pålægsvarer')).toBe(false);
  });
});
