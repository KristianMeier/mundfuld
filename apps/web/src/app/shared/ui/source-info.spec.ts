import { TestBed } from '@angular/core/testing';
import type { FoodSourceInfo } from '@mundfuld/shared';
import { FoodService } from '../../core/api/diary.service';
import { da } from '../i18n/da';
import { SourceInfo, sourceValue } from './source-info';

// Real FCDB values (FoodID 1010) from apps/api/test/fixtures/fcdb-sample.json.
const FCDB: FoodSourceInfo = {
  foodId: '33333333-3333-4333-8333-333333333333',
  name: 'Leverpostej',
  source: 'fcdb',
  per100g: {
    kcal: 237.467,
    protein: 11.267,
    carbs: 4.7,
    fat: 19.2,
    fiber: 0.3,
    sugar: 0.5,
    salt: 1.4,
  },
  fcdb: {
    foodId: '1010',
    foodGroup: 'Pålægsvarer',
    version: '6.1',
    doiUrl: 'https://doi.org/10.11583/DTU.32312844',
  },
  off: null,
};

const OFF: FoodSourceInfo = {
  foodId: '55555555-5555-4555-8555-555555555555',
  name: 'Bio-Skyr natur',
  source: 'off',
  per100g: { kcal: 63, protein: 11, carbs: 4, fat: 0.2, fiber: null, sugar: 3.5, salt: 0.15 },
  fcdb: null,
  off: {
    barcode: '5701975303701',
    productUrl: 'https://world.openfoodfacts.org/product/5701975303701',
    fetchedAt: '2026-11-28T13:05:00.000Z',
  },
};

describe('sourceValue', () => {
  it('never turns a missing value into 0', () => {
    expect(sourceValue(OFF.per100g, 'fiber')).toBe(da.sources.missing);
    expect(sourceValue(FCDB.per100g, 'kcal')).toBe('237 kcal');
    expect(sourceValue(FCDB.per100g, 'protein')).toBe('11,3 g');
    expect(sourceValue({ ...FCDB.per100g, salt: 0 }, 'salt')).toBe('0 g');
    expect(sourceValue({ ...FCDB.per100g, salt: 0.15 }, 'salt')).toBe('0,15 g');
  });
});

describe('SourceInfo', () => {
  const source = vi.fn();

  beforeEach(async () => {
    source.mockReset();
    await TestBed.configureTestingModule({
      imports: [SourceInfo],
      providers: [{ provide: FoodService, useValue: { source } }],
    }).compileComponents();
  });

  async function render(info: FoodSourceInfo, aiFound = false) {
    source.mockResolvedValue(info);
    const fixture = TestBed.createComponent(SourceInfo);
    fixture.componentRef.setInput('foodId', info.foodId);
    fixture.componentRef.setInput('name', info.name);
    fixture.componentRef.setInput('aiFound', aiFound);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('[data-role=source-info]') as HTMLButtonElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { el, button, settle };
  }

  it('opens an FCDB card with dataset, FoodID, food group and DOI; closes with Escape', async () => {
    const { el, button, settle } = await render(FCDB, true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe(da.sources.open('Leverpostej'));
    button.click();
    await settle();
    const card = el.querySelector('[data-testid=source-card]') as HTMLElement;
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(card.id);
    expect(card.textContent).toContain('Den Danske Fødevaredatabase v6.1 (DTU)');
    expect(card.textContent).toContain('1010');
    expect(card.textContent).toContain('Pålægsvarer');
    expect(card.querySelector('a')?.getAttribute('href')).toBe(
      'https://doi.org/10.11583/DTU.32312844',
    );
    expect(el.querySelector('[data-testid=source-ai]')?.textContent).toContain(da.sources.aiFound);
    expect(source).toHaveBeenCalledWith(FCDB.foodId);

    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(el.querySelector('[data-testid=source-card]')).toBeNull();
    expect(document.activeElement).toBe(button);
    // A second open uses the loaded card.
    button.click();
    await settle();
    expect(source).toHaveBeenCalledTimes(1);
  });

  it('opens an Open Food Facts card with barcode, product link, lookup time and the volunteer note', async () => {
    const { el, button, settle } = await render(OFF);
    button.click();
    await settle();
    const card = el.querySelector('[data-testid=source-card]') as HTMLElement;
    expect(card.textContent).toContain('5701975303701');
    expect(card.textContent).toContain(da.sources.offVolunteers);
    expect(card.textContent).toContain('2026');
    expect(card.querySelector('a')?.getAttribute('href')).toBe(OFF.off?.productUrl);
    const values = card.querySelector('[data-testid=source-values]')?.textContent ?? '';
    expect(values).toContain(da.sources.missing);
    expect(el.querySelector('[data-testid=source-ai]')).toBeNull();
  });
});
