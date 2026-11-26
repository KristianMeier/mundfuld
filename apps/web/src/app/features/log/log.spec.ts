import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import type { ParseResult } from '@mundfuld/shared';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { LogService } from '../../core/api/log.service';
import { da } from '../../shared/i18n/da';
import { Log, STEP_DELAYS_MS } from './log';

const empty: ParseResult = {
  aiRequestId: '44444444-4444-4444-8444-444444444444',
  items: [],
  noFoodReason: 'Ingen mad.',
};

describe('Log', () => {
  const parseText = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers();
    parseText.mockReset();
    await TestBed.configureTestingModule({
      imports: [Log],
      providers: [
        provideRouter([]),
        { provide: LogService, useValue: { parseText } },
        { provide: DiaryService, useValue: { add: vi.fn() } },
        { provide: FoodService, useValue: { detail: vi.fn() } },
      ],
    }).compileComponents();
  });
  afterEach(() => vi.useRealTimers());

  async function render() {
    const fixture = TestBed.createComponent(Log);
    fixture.componentRef.setInput('dato', '2026-11-26');
    fixture.componentRef.setInput('maaltid', 'dinner');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (text: string) => {
      const ta = el.querySelector('textarea') as HTMLTextAreaElement;
      ta.value = text;
      ta.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = () => {
      (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { fixture, el, type, submit };
  }

  it('has four tabs where only "Skriv" works', async () => {
    const { el } = await render();
    const tabs = [...el.querySelectorAll('[role=tab]')];
    expect(tabs.map((t) => t.querySelector('span')?.textContent?.trim())).toEqual([
      da.log.tabs.voice,
      da.log.tabs.photo,
      da.log.tabs.photoVoice,
      da.log.tabs.text,
    ]);
    expect(tabs.filter((t) => t.getAttribute('aria-disabled') === 'true')).toHaveLength(3);
    expect(tabs[0]?.textContent).toContain(da.log.comingSoon);
    expect(tabs[3]?.getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('textarea')?.getAttribute('placeholder')).toBe(da.log.textPlaceholder);
  });

  it('asks for text before calling the API', async () => {
    const { el, submit } = await render();
    submit();
    expect(parseText).not.toHaveBeenCalled();
    expect(el.textContent).toContain(da.log.empty);
  });

  it('shows staged progress in an aria-live region, then the review', async () => {
    let resolve!: (r: ParseResult) => void;
    parseText.mockReturnValue(new Promise<ParseResult>((r) => (resolve = r)));
    const { el, fixture, type, submit } = await render();
    type('to rugbrød med leverpostej');
    submit();
    const step = () => el.querySelector('[data-testid=step]');
    expect(step()?.getAttribute('aria-live')).toBe('polite');
    expect(step()?.textContent).toContain(da.log.steps.understanding);
    await vi.advanceTimersByTimeAsync(STEP_DELAYS_MS.matching);
    fixture.detectChanges();
    expect(step()?.textContent).toContain(da.log.steps.matching);

    expect(parseText).toHaveBeenCalledWith({
      text: 'to rugbrød med leverpostej',
      meal: 'dinner',
      localTime: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
    });
    resolve(empty);
    await vi.runAllTimersAsync();
    fixture.detectChanges();
    expect(el.textContent).toContain(da.review.noItemsTitle);
  });

  it('shows the Danish API error with "Prøv igen" and "Søg manuelt"', async () => {
    parseText.mockRejectedValue(
      new HttpErrorResponse({
        status: 504,
        error: { error: { code: 'AI_TIMEOUT', message: 'Det tog for lang tid. Prøv igen.' } },
      }),
    );
    const { el, fixture, type, submit } = await render();
    type('kaffe');
    submit();
    await vi.runAllTimersAsync();
    fixture.detectChanges();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Det tog for lang tid.');
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.review.searchManually);
  });
});
