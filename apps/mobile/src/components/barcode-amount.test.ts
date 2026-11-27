import { barcodeAmountFor, parseBarcodeCount } from './barcode-amount';

const units = [
  { unit: 'portion', grams: 150 },
  { unit: 'pakke', grams: 450 },
];

describe('barcode amount', () => {
  it('parses Danish and English decimals only', () => {
    expect(parseBarcodeCount('1,5')).toBe(1.5);
    expect(parseBarcodeCount(' 2.25 ')).toBe(2.25);
    expect(parseBarcodeCount('1,2,3')).toBeNull();
    expect(parseBarcodeCount('-1')).toBeNull();
    expect(parseBarcodeCount('')).toBeNull();
  });

  it('computes grams for grams and for the product units', () => {
    expect(barcodeAmountFor('125', 'g', units)).toEqual({
      grams: 125,
      unit: null,
      unitCount: null,
    });
    expect(barcodeAmountFor('1,5', 'portion', units)).toEqual({
      grams: 225,
      unit: 'portion',
      unitCount: 1.5,
    });
  });

  it('rejects zero, more than 5.000 g and unknown units (server limits)', () => {
    expect(barcodeAmountFor('0', 'g', units)).toBeNull();
    expect(barcodeAmountFor('5001', 'g', units)).toBeNull();
    expect(barcodeAmountFor('12', 'pakke', units)).toBeNull();
    expect(barcodeAmountFor('1', 'skive', units)).toBeNull();
  });
});
