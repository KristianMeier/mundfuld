import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  type BetaFeature,
  DIET_GUIDELINES,
  DIET_GUIDELINE_KEYS,
  type DietGuidelinesWeek,
  type HistoryResponse,
  type Profile,
  addIsoDays,
  historyAverages,
  mondayOf,
} from '@mundfuld/shared';
import { HistoryService } from '../../core/api/account.service';
import { DietGuidelinesService } from '../../core/api/diet-guidelines.service';
import { ProfileService } from '../../core/api/profile.service';
import { localDateString } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { History } from './history';

const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

function week(monday: string, kcal: (number | null)[], target: number | null): HistoryResponse {
  return {
    from: monday,
    to: addIsoDays(monday, 6),
    targets: { kcal: target, protein: null },
    days: kcal.map((k, i) => ({
      date: addIsoDays(monday, i),
      entryCount: k === null ? 0 : 2,
      totals: k === null ? zero : { kcal: k, protein: k / 20, carbs: 0, fat: 0 },
    })),
  };
}

describe('shared week helpers', () => {
  it('finds Monday for every weekday, across DST and year boundaries', () => {
    expect(mondayOf('2026-11-23')).toBe('2026-11-23'); // Monday
    expect(mondayOf('2026-11-29')).toBe('2026-11-23'); // Sunday
    expect(mondayOf('2026-03-29')).toBe('2026-03-23'); // DST starts in Denmark
    expect(mondayOf('2026-10-25')).toBe('2026-10-19'); // DST ends
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });

  it('averages only days with entries', () => {
    const h = week('2026-11-23', [2000, null, 1800, null, null, null, null], 2000);
    expect(historyAverages(h.days)).toEqual({ loggedDays: 2, kcal: 1900, protein: 95 });
    expect(historyAverages(week('2026-11-23', Array(7).fill(null), null).days)).toBeNull();
  });
});

function profileWith(betaFeatures: BetaFeature[]): Profile {
  return { kcalTarget: null, proteinGTarget: null, autoSendTranscript: false, betaFeatures };
}

describe('History', () => {
  const range = vi.fn();
  const dietWeek = vi.fn();

  async function render(h: HistoryResponse, beta: BetaFeature[] = []) {
    range.mockResolvedValue(h);
    const profile = signal<Profile | null>(profileWith(beta));
    await TestBed.configureTestingModule({
      imports: [History],
      providers: [
        provideRouter([]),
        { provide: HistoryService, useValue: { range } },
        { provide: ProfileService, useValue: { profile, load: vi.fn(async () => profile()) } },
        { provide: DietGuidelinesService, useValue: { week: dietWeek } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(History);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const thisMonday = mondayOf(localDateString());

  it('loads Monday to Sunday of the current week', async () => {
    await render(week(thisMonday, Array(7).fill(null), null));
    expect(range).toHaveBeenCalledWith(thisMonday, addIsoDays(thisMonday, 6));
  });

  it('shows Danish day names, bars, the target line and weekly averages', async () => {
    const el = await render(week(thisMonday, [2100, null, 1800, null, null, null, 1500], 2000));
    const table = el.querySelector('[data-testid=history-table]')!;
    const rows = [...table.querySelectorAll('tbody tr')];
    expect(rows.map((r) => r.querySelector('th')?.textContent?.trim().split(' ')[0])).toEqual(
      da.history.days,
    );
    expect(el.querySelectorAll('[data-testid=bar]')).toHaveLength(3);
    expect(el.querySelectorAll('[data-testid=bar-empty]')).toHaveLength(4);
    expect(el.querySelector('[data-testid=target-line]')).not.toBeNull();
    expect(el.querySelector('[data-testid=target-label]')?.textContent).toContain('2.000 kcal');
    expect(el.querySelector('[data-testid=avg-kcal]')?.textContent?.trim()).toBe('1.800');
    expect(el.querySelector('[data-testid=avg-protein]')?.textContent?.trim()).toBe('90');
    expect(el.querySelector('[data-testid=averages]')?.textContent).toContain(
      da.history.averageBasis(3),
    );
  });

  it('marks a day over the target with neutral text, never a warning colour', async () => {
    const el = await render(week(thisMonday, [2500, null, null, null, null, null, null], 2000));
    const monday = el.querySelector('[data-testid=history-table] tbody tr')!;
    expect(monday.textContent).toContain('2.500');
    expect(monday.textContent).toContain(da.history.overTarget);
    expect(el.innerHTML).not.toMatch(/danger|red-/);
    // Bars are decorative; the table carries the numbers for screen readers.
    expect(el.querySelector('[data-testid=bar]')?.closest('[aria-hidden=true]')).not.toBeNull();
  });

  it('shows empty days neutrally and no target line without a target', async () => {
    const el = await render(week(thisMonday, Array(7).fill(null), null));
    expect(el.querySelector('[data-testid=target-line]')).toBeNull();
    expect(el.textContent).toContain(da.history.notLogged);
    expect(el.textContent).toContain(da.history.emptyWeek);
  });

  it('cannot go past the current week', async () => {
    const el = await render(week(thisMonday, Array(7).fill(null), null));
    const next = el.querySelector<HTMLButtonElement>(`[aria-label="${da.history.nextWeek}"]`);
    const prev = el.querySelector<HTMLButtonElement>(`[aria-label="${da.history.prevWeek}"]`);
    expect(next?.disabled).toBe(true);
    expect(prev?.disabled).toBe(false);
  });
});

describe('Ugen og kostrådene (beta "dietGuidelines")', () => {
  const thisMonday = mondayOf(localDateString());
  const range = vi.fn();
  const dietWeek = vi.fn();

  function guidelines(loggedDays: number): DietGuidelinesWeek {
    const enough = loggedDays >= 4;
    return {
      from: thisMonday,
      to: addIsoDays(thisMonday, 6),
      loggedDays,
      enough,
      guidelines: enough
        ? DIET_GUIDELINE_KEYS.map((key) => ({
            key,
            weekGrams: 0,
            // Over the amount for meat, to check that nothing turns into a warning.
            value: key === 'meat' ? 700 : DIET_GUIDELINES[key].amount / 2,
            amount: DIET_GUIDELINES[key].amount,
            per: DIET_GUIDELINES[key].per,
          }))
        : [],
      vegetablesPerDay: enough ? 150 : null,
      excluded: { entries: enough ? 2 : 0, grams: 300 },
    };
  }

  async function render(beta: BetaFeature[], w: DietGuidelinesWeek) {
    range.mockResolvedValue(week(thisMonday, Array(7).fill(null), null));
    dietWeek.mockResolvedValue(w);
    const profile = signal<Profile | null>(profileWith(beta));
    await TestBed.configureTestingModule({
      imports: [History],
      providers: [
        provideRouter([]),
        { provide: HistoryService, useValue: { range } },
        { provide: ProfileService, useValue: { profile, load: vi.fn(async () => profile()) } },
        { provide: DietGuidelinesService, useValue: { week: dietWeek } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(History);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('is hidden without the beta switch', async () => {
    const el = await render([], guidelines(5));
    expect(el.querySelector('[data-testid=diet-guidelines]')).toBeNull();
    expect(dietWeek).not.toHaveBeenCalled();
  });

  it('says "for few days" below 4 logged days', async () => {
    const el = await render(['dietGuidelines'], guidelines(3));
    expect(dietWeek).toHaveBeenCalledWith(thisMonday);
    const box = el.querySelector('[data-testid=diet-guidelines]')!;
    expect(box.textContent).toContain(da.dietGuidelines.tooFewDays);
    expect(box.querySelectorAll('[data-testid=diet-bar]')).toHaveLength(0);
  });

  it('shows neutral bars with the source, and wholegrain without a bar', async () => {
    const el = await render(['dietGuidelines'], guidelines(5));
    const box = el.querySelector('[data-testid=diet-guidelines]')!;
    const items = [...box.querySelectorAll('[data-testid=diet-guideline]')];
    expect(items.map((i) => i.getAttribute('data-key'))).toEqual([...DIET_GUIDELINE_KEYS]);
    expect(box.querySelectorAll('[data-testid=diet-bar]')).toHaveLength(DIET_GUIDELINE_KEYS.length);
    const veg = items[0]!;
    expect(veg.textContent).toContain('300 g pr. dag · kostrådet: 600 g');
    expect(veg.querySelector('a')?.getAttribute('href')).toBe(
      DIET_GUIDELINES.vegetablesFruit.sourceUrl,
    );
    // Over the amount: capped bar, same colour, no judging words.
    const meat = box.querySelector('[data-key=meat] [data-testid=diet-bar]') as HTMLElement;
    expect(meat.style.width).toBe('100%');
    expect(box.innerHTML).not.toMatch(/danger|red-|fejl/);
    const wholegrain = box.querySelector('[data-testid=diet-wholegrain]')!;
    expect(wholegrain.textContent).toContain(da.dietGuidelines.notComputable);
    expect(wholegrain.querySelector('[data-testid=diet-bar]')).toBeNull();
    expect(box.querySelector('[data-testid=diet-excluded]')?.textContent).toContain(
      da.dietGuidelines.excluded(2),
    );
  });
});
