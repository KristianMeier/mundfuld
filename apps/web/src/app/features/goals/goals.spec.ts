import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { ProfileService } from '../../core/api/profile.service';
import { da } from '../../shared/i18n/da';
import { Goals, optionalInt } from './goals';

describe('optionalInt', () => {
  it('handles empty, Danish thousands separators and invalid input', () => {
    expect(optionalInt('')).toBeNull();
    expect(optionalInt(' 2.000 ')).toBe(2000);
    expect(optionalInt('2000')).toBe(2000);
    expect(optionalInt('2000,5')).toBeUndefined();
    expect(optionalInt('masser')).toBeUndefined();
  });
});

describe('Goals', () => {
  const saveGoals = vi.fn().mockResolvedValue({});

  beforeEach(async () => {
    saveGoals.mockClear();
    await TestBed.configureTestingModule({
      imports: [Goals],
      providers: [
        provideRouter([]),
        { provide: ProfileService, useValue: { saveGoals, profile: signal(undefined) } },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  async function setup() {
    const fixture = TestBed.createComponent(Goals);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const type = async (id: string, value: string) => {
      const i = el.querySelector<HTMLInputElement>(`#${id}`)!;
      i.value = value;
      i.dispatchEvent(new Event('input'));
      await settle();
    };
    const click = async (label: string) => {
      [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click();
      await settle();
    };
    return { el, type, click };
  }

  it('never asks for weight, height or age', async () => {
    const { el } = await setup();
    const text = el.textContent ?? '';
    expect(text).not.toMatch(/vægt|højde|alder|fødsel/i);
  });

  it('can be skipped', async () => {
    const { click } = await setup();
    await click(da.goals.skip);
    expect(saveGoals).toHaveBeenCalledWith({ kcalTarget: null, proteinGTarget: null });
  });

  it('saves a kcal target and an optional protein target', async () => {
    const { type, click } = await setup();
    await type('kcal', '2.000');
    await type('protein', '120');
    await click(da.goals.save);
    expect(saveGoals).toHaveBeenCalledWith({ kcalTarget: 2000, proteinGTarget: 120 });
  });

  it('refuses a target below 1200 kcal with a kind message', async () => {
    const { el, type, click } = await setup();
    await type('kcal', '900');
    await click(da.goals.save);
    expect(saveGoals).not.toHaveBeenCalled();
    expect(el.textContent).toContain(da.goals.errors.kcalLow);
  });
});

describe('Goals: 600 kcal (TODO 1)', () => {
  const saveGoals = vi.fn().mockResolvedValue({});

  beforeEach(async () => {
    saveGoals.mockClear();
    await TestBed.configureTestingModule({
      imports: [Goals],
      providers: [
        provideRouter([]),
        { provide: ProfileService, useValue: { saveGoals, profile: signal(undefined) } },
      ],
    }).compileComponents();
  });

  it('shows the kind message on the field, marks it invalid and saves nothing', async () => {
    const fixture = TestBed.createComponent(Goals);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    const input = el.querySelector<HTMLInputElement>('#kcal')!;
    input.value = '600';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(saveGoals).not.toHaveBeenCalled();
    expect(el.querySelector('.field-error')?.textContent).toContain(da.goals.errors.kcalLow);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('kcal-hint kcal-error');
  });
});
