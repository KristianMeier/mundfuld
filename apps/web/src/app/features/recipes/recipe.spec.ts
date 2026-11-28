import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import {
  type FoodCandidate,
  type RecipeParseResult,
  nutritionForGrams,
  sumMacros,
} from '@mundfuld/shared';
import { FoodService } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { RecipesService } from '../../core/api/recipes.service';
import { da } from '../../shared/i18n/da';
import { Recipe, parseServings } from './recipe';

// Real FCDB per-100 g values (1671 rugbrød, 1010 leverpostej, 1662 æg).
const RUGBROD = { kcal: 197.742, protein: 5.463, carbs: 36.466, fat: 1.454 };
const LEVERPOSTEJ = { kcal: 237.467, protein: 11.267, carbs: 4.7, fat: 19.2 };
const AEG = { kcal: 134.181, protein: 11.988, carbs: 0.4, fat: 9.403 };

const ID = {
  rugbrod: '11111111-1111-4111-8111-111111111111',
  lever: '33333333-3333-4333-8333-333333333333',
  aeg: '55555555-5555-4555-8555-555555555555',
  ai: '44444444-4444-4444-8444-444444444444',
};

function cand(id: string, name: string, per100g: typeof RUGBROD, grams: number): FoodCandidate {
  return {
    foodId: id,
    name,
    source: 'fcdb',
    score: 1,
    per100g,
    computed: nutritionForGrams(per100g, grams),
  };
}

const RESULT: RecipeParseResult = {
  aiRequestId: ID.ai,
  title: 'Smørrebrød',
  servings: 4,
  servingsStated: true,
  note: 'Jeg har regnet med almindelig leverpostej.',
  items: [
    {
      aiName: 'rugbrød',
      quantity: { grams: 360, unit: 'skive', unitCount: 8 },
      aiConfidence: 'medium',
      match: cand(ID.rugbrod, 'Rugbrød, fuldkorn, industrifremstillet', RUGBROD, 360),
      alternatives: [],
      needsReview: false,
    },
    {
      aiName: 'leverpostej',
      quantity: { grams: 200 },
      aiConfidence: 'high',
      match: cand(ID.lever, 'Leverpostej', LEVERPOSTEJ, 200),
      alternatives: [],
      needsReview: false,
    },
    {
      aiName: 'æg',
      quantity: { grams: 240, unit: 'stk', unitCount: 4 },
      aiConfidence: 'medium',
      match: null,
      alternatives: [cand(ID.aeg, 'Æg, høne, burhøns, rå', AEG, 240)],
      needsReview: true,
    },
  ],
  skipped: [{ aiName: 'kartofler', grams: 12000, reason: 'grams_out_of_range' }],
  perServing: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
};

describe('parseServings', () => {
  it('accepts whole numbers 1–50', () => {
    expect(parseServings('4')).toBe(4);
    expect(parseServings(' 12 ')).toBe(12);
    for (const bad of ['0', '51', '2,5', '', 'fire']) expect(parseServings(bad)).toBeNull();
  });
});

describe('Recipe', () => {
  const parse = vi.fn();
  const save = vi.fn();
  const detail = vi.fn();
  const profile = signal<{ betaFeatures: string[] } | null>({ betaFeatures: ['recipes'] });

  beforeEach(async () => {
    profile.set({ betaFeatures: ['recipes'] });
    parse.mockReset().mockResolvedValue(RESULT);
    save.mockReset().mockImplementation((input: { name: string }) =>
      Promise.resolve({
        id: ID.ai,
        name: input.name,
        createdAt: '',
        items: [],
        totals: RESULT.perServing,
      }),
    );
    detail.mockReset();
    await TestBed.configureTestingModule({
      imports: [Recipe],
      providers: [
        provideRouter([]),
        { provide: ProfileService, useValue: { profile } },
        { provide: RecipesService, useValue: { parse, save } },
        { provide: FoodService, useValue: { detail } },
      ],
    }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(Recipe);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().includes(text));
    const type = async (selector: string, value: string) => {
      const field = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
      if (!field) throw new Error(`no ${selector}`);
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle();
    };
    return { el, settle, button, type };
  }

  it('explains how to switch the beta on', async () => {
    profile.set({ betaFeatures: [] });
    const { el } = await render();
    expect(el.querySelector('[data-testid=recipes-off]')?.textContent).toContain(da.recipes.off);
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('asks for the text before calling the API', async () => {
    const { el, button, settle } = await render();
    button(da.recipes.find)?.click();
    await settle();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.recipes.textRequired);
    expect(parse).not.toHaveBeenCalled();
  });

  it('reviews ingredients, shows nutrition per serving and saves one serving', async () => {
    const { el, button, type, settle } = await render();
    await type('#recipe-text', 'Smørrebrød til 4\n8 skiver rugbrød\n200 g leverpostej\n4 æg');
    button(da.recipes.find)?.click();
    await settle();
    expect(parse).toHaveBeenCalledWith(
      'Smørrebrød til 4\n8 skiver rugbrød\n200 g leverpostej\n4 æg',
    );

    expect(el.querySelector<HTMLInputElement>('#recipe-name')?.value).toBe('Smørrebrød');
    expect(el.querySelector<HTMLInputElement>('#recipe-servings')?.value).toBe('4');
    expect(el.querySelector('[data-testid=ai-note]')?.textContent).toContain(
      'almindelig leverpostej',
    );
    expect(el.querySelector('[data-testid=skipped]')?.textContent).toContain('12 kg kartofler');
    expect(el.querySelectorAll('[data-testid=recipe-items] > li')).toHaveLength(3);
    expect(el.querySelector('[data-testid=unmatched]')?.textContent).toContain('1 ingrediens');

    // Per serving from the matched foods: (rugbrød 360 g + leverpostej 200 g) ÷ 4.
    const kcal =
      sumMacros([nutritionForGrams(RUGBROD, 360), nutritionForGrams(LEVERPOSTEJ, 200)]).kcal / 4;
    expect(el.querySelector('[data-testid=per-serving]')?.textContent).toContain(
      `${Math.round(kcal)} kcal`,
    );

    // Choosing the egg suggestion and switching to 2 servings changes the numbers.
    button('Æg, høne, burhøns, rå')?.click();
    await settle();
    expect(el.querySelector('[data-testid=unmatched]')).toBeNull();
    el.querySelector<HTMLButtonElement>(`button[aria-label="${da.recipes.fewer}"]`)?.click();
    el.querySelector<HTMLButtonElement>(`button[aria-label="${da.recipes.fewer}"]`)?.click();
    await settle();
    expect(el.querySelector<HTMLInputElement>('#recipe-servings')?.value).toBe('2');
    const kcal2 =
      sumMacros([
        nutritionForGrams(RUGBROD, 360),
        nutritionForGrams(LEVERPOSTEJ, 200),
        nutritionForGrams(AEG, 240),
      ]).kcal / 2;
    expect(el.querySelector('[data-testid=per-serving]')?.textContent).toContain(
      `${Math.round(kcal2)} kcal`,
    );

    button(da.recipes.save)?.click();
    await settle();
    expect(save).toHaveBeenCalledWith({
      name: 'Smørrebrød',
      servings: 2,
      items: [
        { foodId: ID.rugbrod, grams: 360 },
        { foodId: ID.lever, grams: 200 },
        { foodId: ID.aeg, grams: 240 },
      ],
    });
    expect(el.querySelector('[data-testid=recipe-saved]')?.textContent).toContain(
      da.recipes.saved('Smørrebrød'),
    );
  }, 20_000);

  it('validates the name and servings, and shows server errors', async () => {
    const { el, button, type, settle } = await render();
    await type('#recipe-text', 'noget');
    button(da.recipes.find)?.click();
    await settle();
    await type('#recipe-servings', '0');
    expect(el.querySelector('#recipe-servings-hint')?.textContent).toContain(
      da.recipes.servingsInvalid,
    );
    await type('#recipe-servings', '4');
    await type('#recipe-name', '  ');
    button(da.recipes.save)?.click();
    await settle();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.recipes.nameRequired);
    expect(save).not.toHaveBeenCalled();

    await type('#recipe-name', 'Smørrebrød');
    save.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { error: { code: 'TOO_MANY', message: 'Du kan højst have 50 gemte måltider.' } },
      }),
    );
    button(da.recipes.save)?.click();
    await settle();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('højst have 50');
  });

  it('tells the user when no ingredients were found and keeps the text', async () => {
    parse.mockResolvedValueOnce({
      ...RESULT,
      items: [],
      skipped: [],
      noRecipeReason: 'Teksten er ikke en opskrift.',
    });
    const { el, button, type, settle } = await render();
    await type('#recipe-text', 'hej');
    button(da.recipes.find)?.click();
    await settle();
    expect(el.textContent).toContain('Teksten er ikke en opskrift.');
    button(da.recipes.tryAgain)?.click();
    await settle();
    expect(el.querySelector<HTMLTextAreaElement>('#recipe-text')?.value).toBe('hej');
  });
});
