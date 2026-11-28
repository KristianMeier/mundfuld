import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { type BarcodeProduct, apiError } from '@mundfuld/shared';
import { BarcodeService } from '../../core/api/barcode.service';
import { ProfileService } from '../../core/api/profile.service';
import { DiaryService } from '../../core/api/diary.service';
import { da } from '../../shared/i18n/da';
import { Barcode } from './barcode';
import { BarcodeScanner, type CameraProblem, type ScannerState } from './scanner';

// Values from data/info-about-FCDB-and-OFF.md section 3 (Thise Bio-Skyr, fibre missing).
const thise: BarcodeProduct = {
  barcode: '5701975303701',
  quantity: '400g',
  complete: true,
  food: {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Bio-Skyr natur',
    source: 'off',
    brand: 'Bio Skyr Thise von Senns',
    category: null,
    per100g: { kcal: 60, protein: 11, carbs: 3.5, fat: 0.2, fiber: null, sugar: 3.5, salt: 0.15 },
    portionUnits: [{ unit: 'pakke', grams: 400 }],
    isFavorite: false,
  },
};

/** Beta features are off unless a test switches them on. */
const profile = signal<{ betaFeatures: string[] } | null>(null);

describe('Barcode', () => {
  const lookup = vi.fn();
  const add = vi.fn();
  const scanner = {
    state: signal<ScannerState>('idle'),
    problem: signal<CameraProblem | null>(null),
    start: vi.fn(),
    stop: vi.fn(),
  };

  beforeEach(async () => {
    lookup.mockReset().mockResolvedValue(thise);
    add.mockReset().mockResolvedValue([]);
    scanner.start.mockReset().mockResolvedValue(undefined);
    scanner.stop.mockReset();
    scanner.problem.set(null);
    scanner.state.set('idle');
    TestBed.configureTestingModule({
      imports: [Barcode],
      providers: [
        { provide: ProfileService, useValue: { profile } },
        provideRouter([]),
        { provide: BarcodeService, useValue: { lookup } },
        { provide: DiaryService, useValue: { add } },
      ],
    });
    TestBed.overrideComponent(Barcode, {
      set: { providers: [{ provide: BarcodeScanner, useValue: scanner }] },
    });
    await TestBed.compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  async function setup() {
    const fixture = TestBed.createComponent(Barcode);
    fixture.componentRef.setInput('dato', '2020-01-15');
    fixture.componentRef.setInput('maaltid', 'breakfast');
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const typeCode = async (code: string) => {
      const input = el.querySelector<HTMLInputElement>('#ean')!;
      input.value = code;
      input.dispatchEvent(new Event('input'));
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle();
    };
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;
    return { el, settle, typeCode, button };
  }

  it('does not touch the camera until the user taps', async () => {
    const { el } = await setup();
    expect(scanner.start).not.toHaveBeenCalled();
    expect(el.textContent).toContain(da.barcode.cameraExplain);
  });

  it('rejects a typed code with a wrong check digit', async () => {
    const { el, typeCode } = await setup();
    await typeCode('5701975303702');
    expect(lookup).not.toHaveBeenCalled();
    expect(el.textContent).toContain(da.barcode.invalid);
  });

  it('shows the product with source, attribution and "–" for missing values, and saves it', async () => {
    const { el, typeCode, button, settle } = await setup();
    await typeCode('5701975303701');
    expect(lookup).toHaveBeenCalledWith('5701975303701');
    const card = el.querySelector('[data-testid=product]')!;
    expect(card.textContent).toContain('Bio-Skyr natur');
    expect(card.textContent).toContain('Bio Skyr Thise von Senns');
    expect(card.textContent).toContain('400g');
    expect(card.textContent).toContain(da.barcode.source);
    expect(card.textContent).toContain(da.barcode.attribution);
    expect(card.textContent).toContain('ODbL');
    expect(el.querySelector('[data-testid=n-fiber]')?.textContent?.trim()).toBe('–');
    expect(el.querySelector('[data-testid=n-protein]')?.textContent).toContain('11');
    // Thise Bio-Skyr: OFF says salt 0.15 g – not rounded to 0,2 g (TODO 2).
    expect(el.querySelector('[data-testid=n-salt]')?.textContent?.trim()).toBe('0,15 g');
    expect(el.querySelector('[data-testid=n-carbs]')?.textContent?.trim()).toBe('3,5 g');

    button(da.barcode.save).click();
    await settle();
    expect(add).toHaveBeenCalledWith({
      date: '2020-01-15',
      meal: 'breakfast',
      items: [
        {
          foodId: thise.food.id,
          grams: 100,
          unit: null,
          unitCount: null,
          logSource: 'barcode',
        },
      ],
    });
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/'], {
      queryParams: { dato: '2020-01-15' },
    });
  });

  it('starts with one serving when OFF has a serving size', async () => {
    lookup.mockResolvedValue({
      ...thise,
      food: { ...thise.food, portionUnits: [{ unit: 'portion', grams: 150 }] },
    });
    const { el, typeCode } = await setup();
    await typeCode('5701975303701');
    expect(el.querySelector('[data-testid=amount-preview]')?.textContent).toContain('150');
  });

  it('marks incomplete products and offers manual search instead of saving', async () => {
    lookup.mockResolvedValue({
      ...thise,
      complete: false,
      food: { ...thise.food, per100g: { ...thise.food.per100g, fat: null } },
    });
    const { el, typeCode } = await setup();
    await typeCode('5701975303701');
    const alert = el.querySelector('[data-testid=incomplete]')!;
    expect(alert.textContent).toContain('Ufuldstændige næringsdata');
    expect(alert.textContent).toContain(da.barcode.searchManually);
    expect(el.textContent).not.toContain(da.barcode.save);
  });

  it('says when OFF does not know the product and links to manual search', async () => {
    lookup.mockRejectedValue(
      new HttpErrorResponse({
        status: 404,
        error: apiError('NOT_FOUND', 'Produktet findes ikke i Open Food Facts.'),
      }),
    );
    const { el, typeCode } = await setup();
    await typeCode('0000000000000');
    const box = el.querySelector('[data-testid=not-found]')!;
    expect(box.textContent).toContain(da.barcode.notFoundTitle);
    const link = box.querySelector('a')!;
    expect(link.textContent).toContain(da.barcode.searchManually);
    expect(link.getAttribute('href')).toContain('/search');
  });

  it('shows "Prøv igen om et øjeblik" when OFF is busy', async () => {
    lookup.mockRejectedValue(
      new HttpErrorResponse({
        status: 503,
        error: apiError('OFF_BUSY', 'Prøv igen om et øjeblik.'),
      }),
    );
    const { el, typeCode } = await setup();
    await typeCode('5701975303701');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Prøv igen om et øjeblik.');
    expect(el.querySelector('#ean')).not.toBeNull();
  });

  it('looks up a scanned code', async () => {
    scanner.start.mockImplementation(
      async (_video: HTMLVideoElement, onCode: (c: string) => void) => onCode('5701975303701'),
    );
    const { el, button, settle } = await setup();
    button(da.barcode.start).click();
    await settle();
    expect(scanner.start).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith('5701975303701');
    expect(el.querySelector('[data-testid=product]')).not.toBeNull();
  });

  it('explains how to allow the camera when it was denied', async () => {
    scanner.start.mockImplementation(async () => scanner.problem.set('denied'));
    const { el, button, settle } = await setup();
    button(da.barcode.start).click();
    await settle();
    const help = el.querySelector('[data-testid=camera-problem]')!;
    expect(help.textContent).toContain(da.barcode.deniedTitle);
    expect(help.textContent).toContain('Safari');
    expect(help.textContent).toContain(da.barcode.deniedManual);
  });
});
