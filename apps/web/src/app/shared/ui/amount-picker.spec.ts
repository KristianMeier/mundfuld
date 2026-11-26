import { TestBed } from '@angular/core/testing';
import { type Amount, AmountPicker } from './amount-picker';

// Rugbrød, fuldkorn, industrifremstillet (FCDB 1671), values from the API test fixture.
const per100g = {
  kcal: 197.742,
  protein: 5.463,
  carbs: 36.466,
  fat: 1.454,
  fiber: null,
  sugar: null,
  salt: null,
};
const units = [
  { unit: 'skive', grams: 45 },
  { unit: 'spsk', grams: 15 },
];

async function setup(initial: Amount | null = null) {
  const fixture = TestBed.createComponent(AmountPicker);
  fixture.componentRef.setInput('per100g', per100g);
  fixture.componentRef.setInput('portionUnits', units);
  fixture.componentRef.setInput('initial', initial);
  const emitted: (Amount | null)[] = [];
  fixture.componentInstance.amountChange.subscribe((a) => emitted.push(a));
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  return { el, emitted, settle, fixture };
}

describe('AmountPicker', () => {
  it('starts with one slice for bread and shows grams and kcal', async () => {
    const { el, emitted } = await setup();
    expect(emitted.at(-1)).toEqual({ grams: 45, unit: 'skive', unitCount: 1 });
    expect(el.querySelector('[data-testid=amount-preview]')?.textContent).toContain('45 g');
    expect(el.querySelector('[data-testid=amount-preview]')?.textContent).toContain('89 kcal');
  });

  it('accepts a Danish decimal count', async () => {
    const { el, emitted, settle } = await setup();
    const input = el.querySelector<HTMLInputElement>('input')!;
    input.value = '1,5';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(emitted.at(-1)).toEqual({ grams: 67.5, unit: 'skive', unitCount: 1.5 });
  });

  it('restores an existing entry and steps with the buttons', async () => {
    const { el, emitted, settle } = await setup({ grams: 90, unit: 'skive', unitCount: 2 });
    expect(emitted.at(-1)).toEqual({ grams: 90, unit: 'skive', unitCount: 2 });
    (el.querySelectorAll('button')[1] as HTMLButtonElement).click(); // +
    await settle();
    expect(emitted.at(-1)).toEqual({ grams: 112.5, unit: 'skive', unitCount: 2.5 });
  });

  it('emits null for an invalid amount', async () => {
    const { el, emitted, settle } = await setup();
    const input = el.querySelector<HTMLInputElement>('input')!;
    input.value = 'meget';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(emitted.at(-1)).toBeNull();
  });
});
