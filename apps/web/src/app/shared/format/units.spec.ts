import { unitCountText } from './units';

describe('unitCountText', () => {
  it('shows bread slices and other units as they are', () => {
    expect(unitCountText(2, 'skive', 'Brød')).toBe('2 skiver');
    expect(unitCountText(1, 'skive', 'Brød')).toBe('1 skive');
    expect(unitCountText(0.5, 'skive', 'Brød')).toBe('0,5 skive');
    expect(unitCountText(1.5, 'kop', null)).toBe('1,5 kopper');
    expect(unitCountText(1, 'bæger', 'Syrnede mælkeprodukter')).toBe('1 bæger');
    expect(unitCountText(2, 'bæger', 'Syrnede mælkeprodukter')).toBe('2 bægre');
  });

  it('says "pålæg til 2 skiver" for leverpostej and other toppings (TODO 2)', () => {
    expect(unitCountText(2, 'skive', 'Pålægsvarer')).toBe('pålæg til 2 skiver');
    expect(unitCountText(1, 'skive', 'Pålægssalater')).toBe('pålæg til 1 skive');
    // Cheese slices are slices; OFF foods have no category.
    expect(unitCountText(2, 'skive', 'Fast løbeost')).toBe('2 skiver');
    expect(unitCountText(2, 'skive', null)).toBe('2 skiver');
  });
});
