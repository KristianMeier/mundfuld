import { fraction, macroBars, ringArc } from './progress';

describe('fraction', () => {
  it('is value / target, clamped to 0–1', () => {
    expect(fraction(500, 2000)).toBe(0.25);
    expect(fraction(2400, 2000)).toBe(1);
    expect(fraction(-5, 2000)).toBe(0);
  });

  it('is 0 without a usable target or value', () => {
    expect(fraction(500, null)).toBe(0);
    expect(fraction(500, 0)).toBe(0);
    expect(fraction(Number.NaN, 2000)).toBe(0);
  });
});

describe('ringArc', () => {
  it('splits the circumference into dash and gap', () => {
    const { circumference, dash, gap } = ringArc(10, 0.25);
    expect(circumference).toBeCloseTo(62.83, 2);
    expect(dash).toBeCloseTo(15.71, 2);
    expect(dash + gap).toBeCloseTo(circumference, 6);
  });

  it('clamps progress', () => {
    expect(ringArc(10, 2).gap).toBe(0);
    expect(ringArc(10, -1).dash).toBe(0);
  });
});

describe('macroBars', () => {
  it('uses the protein target when there is one', () => {
    const bars = macroBars({ protein: 45, carbs: 100, fat: 20 }, 90);
    expect(bars.protein).toBe(0.5);
  });

  it('shows shares of macro energy without a target (4/4/9 kcal per g)', () => {
    // 25 g protein = 100 kcal, 25 g carbs = 100 kcal, 22,2 g fat ≈ 200 kcal → 25 % / 25 % / 50 %
    const bars = macroBars({ protein: 25, carbs: 25, fat: 200 / 9 }, null);
    expect(bars.protein).toBeCloseTo(0.25, 6);
    expect(bars.carbs).toBeCloseTo(0.25, 6);
    expect(bars.fat).toBeCloseTo(0.5, 6);
  });

  it('is all zero on an empty day', () => {
    expect(macroBars({ protein: 0, carbs: 0, fat: 0 }, null)).toEqual({
      protein: 0,
      carbs: 0,
      fat: 0,
    });
  });
});
