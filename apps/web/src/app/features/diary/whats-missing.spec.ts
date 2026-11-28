import { TestBed } from '@angular/core/testing';
import type { DiaryDay, ProteinSuggestions } from '@mundfuld/shared';
import { DiaryService } from '../../core/api/diary.service';
import { SuggestionsService } from '../../core/api/suggestions.service';
import { da } from '../../shared/i18n/da';
import { WhatsMissing, suggestionsText } from './whats-missing';

const empty = { entries: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 } };
const day: DiaryDay = {
  date: '2026-11-28',
  targets: { kcal: 2000, protein: 120 },
  totals: { kcal: 178, protein: 4.9, carbs: 32.8, fat: 1.3 },
  meals: { breakfast: empty, lunch: empty, dinner: empty, snack: empty },
};

// Real FCDB values (Skyr 1693, Tun i vand 825) – numbers as the API computes them.
const SUGGESTIONS: ProteinSuggestions = {
  date: '2026-11-28',
  status: 'suggestions',
  proteinLeft: 115.1,
  kcalLeft: 1822,
  suggestions: [
    {
      food: {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Skyr, 0.2 % fedt',
        source: 'fcdb',
        brand: null,
        category: 'Syrnede mælkeprodukter',
        per100g: { kcal: 60.9, protein: 10.775, carbs: 4, fat: 0.2, fiber: 0, sugar: 4, salt: 0.1 },
        score: 1,
      },
      grams: 200,
      kcal: 121.8,
      protein: 21.55,
      favorite: true,
    },
    {
      food: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Tun i vand, konserves',
        source: 'fcdb',
        brand: null,
        category: 'Fiskekonserves',
        per100g: {
          kcal: 106.563,
          protein: 23.941,
          carbs: 0,
          fat: 1.1,
          fiber: 0,
          sugar: 0,
          salt: 0.9,
        },
        score: 1,
      },
      grams: 100,
      kcal: 106.6,
      protein: 23.9,
      favorite: false,
    },
  ],
};

describe('suggestionsText', () => {
  it('words every status from the template – never "eat less"', () => {
    expect(suggestionsText(SUGGESTIONS)).toBe(da.whatsMissing.intro('115', '1.822'));
    const base = { ...SUGGESTIONS, suggestions: [] };
    expect(suggestionsText({ ...base, status: 'no_room' })).toBe(da.whatsMissing.noRoom);
    expect(suggestionsText({ ...base, status: 'reached' })).toBe(da.whatsMissing.reached);
    expect(suggestionsText({ ...base, status: 'no_target' })).toBe(da.whatsMissing.noTarget);
    expect(suggestionsText({ ...base, status: 'none' })).toBe(da.whatsMissing.none);
    expect(suggestionsText({ ...SUGGESTIONS, kcalLeft: null })).toBe(
      da.whatsMissing.intro('115', null),
    );
  });
});

describe('WhatsMissing', () => {
  const protein = vi.fn();
  const add = vi.fn();

  beforeEach(async () => {
    protein.mockReset().mockResolvedValue(SUGGESTIONS);
    add.mockReset().mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [WhatsMissing],
      providers: [
        { provide: SuggestionsService, useValue: { protein } },
        { provide: DiaryService, useValue: { add } },
      ],
    }).compileComponents();
  });

  it('is collapsed until asked, then lists the suggestions and logs one on "Tilføj"', async () => {
    const fixture = TestBed.createComponent(WhatsMissing);
    fixture.componentRef.setInput('date', '2026-11-28');
    fixture.componentRef.setInput('day', day);
    const added = vi.fn();
    fixture.componentInstance.added.subscribe(added);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    expect(protein).not.toHaveBeenCalled();
    const toggle = el.querySelector('[data-role=whats-missing-toggle]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await settle();
    expect(protein).toHaveBeenCalledWith('2026-11-28');
    expect(el.querySelector('[data-testid=whats-missing-text]')?.textContent).toContain(
      'Du mangler 115 g protein',
    );
    expect(el.textContent).toContain('200 g · 122 kcal · 21,6 g protein · Favorit');
    const addTuna = el.querySelector(
      `button[aria-label="${da.whatsMissing.add('Tun i vand, konserves')}"]`,
    ) as HTMLButtonElement;
    addTuna.click();
    await settle();
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-11-28',
        items: [
          { foodId: '22222222-2222-4222-8222-222222222222', grams: 100, logSource: 'search' },
        ],
      }),
    );
    expect(added).toHaveBeenCalled();
  });

  it('shows the neutral message when there are no kcal left', async () => {
    protein.mockResolvedValue({
      ...SUGGESTIONS,
      status: 'no_room',
      kcalLeft: -50,
      suggestions: [],
    });
    const fixture = TestBed.createComponent(WhatsMissing);
    fixture.componentRef.setInput('date', '2026-11-28');
    fixture.componentRef.setInput('day', day);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-role=whats-missing-toggle]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid=whats-missing-text]')?.textContent).toBe(
      da.whatsMissing.noRoom,
    );
    expect(el.querySelectorAll('li')).toHaveLength(0);
  });
});
