import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import type { ParseResult } from '@mundfuld/shared';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { LogService } from '../../core/api/log.service';
import { ProfileService } from '../../core/api/profile.service';
import { da } from '../../shared/i18n/da';
import {
  FakeAudioContext,
  FakeMediaRecorder,
  FakeStream,
  setMediaDevices,
} from './fake-media.testing';
import { fakePhotoFile, installFakeCanvas } from './fake-image.testing';
import { Log, STEP_DELAYS_MS } from './log';
import { ReviewDraftService } from './review-draft';

const empty: ParseResult = {
  aiRequestId: '44444444-4444-4444-8444-444444444444',
  items: [],
  skipped: [],
  noFoodReason: 'Ingen mad.',
};

describe('Log', () => {
  const parseText = vi.fn();
  const transcribe = vi.fn();
  const parseMedia = vi.fn();
  const add = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers();
    parseText.mockReset();
    transcribe.mockReset();
    parseMedia.mockReset();
    add.mockReset().mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [Log],
      providers: [
        provideRouter([]),
        { provide: LogService, useValue: { parseText, transcribe, parseMedia } },
        { provide: DiaryService, useValue: { add } },
        {
          provide: ProfileService,
          useValue: {
            profile: signal({
              kcalTarget: null,
              proteinGTarget: null,
              autoSendTranscript: false,
              betaFeatures: [],
            }),
          },
        },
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

  it('has four working tabs (M6: photo and photo + voice enabled)', async () => {
    const { el } = await render();
    const tabs = [...el.querySelectorAll('[role=tab]')];
    expect(tabs.map((t) => t.querySelector('span:last-child')?.textContent?.trim())).toEqual([
      da.log.tabs.voice,
      da.log.tabs.photo,
      da.log.tabs.photoVoice,
      da.log.tabs.text,
    ]);
    expect(tabs.map((t) => t.getAttribute('aria-disabled'))).toEqual([
      'false',
      'false',
      'false',
      'false',
    ]);
    expect(el.textContent).not.toContain(da.log.comingSoon);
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
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.review.tryAgain);
  });

  it('hides "Prøv igen" when the daily limit is reached', async () => {
    parseText.mockRejectedValue(
      new HttpErrorResponse({
        status: 429,
        error: { error: { code: 'RATE_LIMITED', message: 'Du har brugt dine 60 AI-logninger.' } },
      }),
    );
    const { el, fixture, type, submit } = await render();
    type('kaffe');
    submit();
    await vi.runAllTimersAsync();
    fixture.detectChanges();
    const alert = el.querySelector('[role=alert]')?.textContent ?? '';
    expect(alert).toContain('Du har brugt dine 60 AI-logninger.');
    expect(alert).not.toContain(da.review.tryAgain);
    expect(alert).toContain(da.review.searchManually);
  });

  it('roving tabindex: only the selected tab is tabbable, arrow keys move focus', async () => {
    const { el } = await render();
    const tabs = [...el.querySelectorAll<HTMLElement>('[role=tab]')];
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1', '0']);
    expect(tabs.map((t) => t.getAttribute('aria-controls'))).toEqual([
      null,
      null,
      null,
      'panel-text',
    ]);
    expect(el.querySelector('[role=tabpanel]')?.getAttribute('aria-labelledby')).toBe('tab-text');
    tabs[3]!.focus();
    const key = (k: string) =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true }),
      );
    key('ArrowRight');
    expect(document.activeElement).toBe(tabs[0]);
    key('ArrowLeft');
    expect(document.activeElement).toBe(tabs[3]);
    key('Home');
    expect(document.activeElement).toBe(tabs[0]);
    key('End');
    expect(document.activeElement).toBe(tabs[3]);
  });

  it('links the field error to the textarea', async () => {
    const { el, submit } = await render();
    const ta = el.querySelector('textarea')!;
    expect(ta.getAttribute('aria-describedby')).toBe('log-text-hint');
    submit();
    expect(ta.getAttribute('aria-describedby')).toBe('log-text-hint log-text-error');
    expect(el.querySelector('#log-text-error')?.textContent).toContain(da.log.empty);
  });

  it('moves focus to the heading when the result appears; neutral heading when empty', async () => {
    parseText.mockResolvedValue(empty);
    const { el, fixture, type, submit } = await render();
    type('jeg gik en tur');
    submit();
    await vi.runAllTimersAsync();
    fixture.detectChanges();
    const h1 = el.querySelector('h1')!;
    expect(h1.textContent?.trim()).toBe(da.log.title);
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(h1);
  });

  it('uses plain words for the matching step', () => {
    expect(da.log.steps.matching).toBe('Finder varer i fødevaredatabasen…');
  });

  it('shows the kept review again when coming back from pick mode', async () => {
    const drafts = TestBed.inject(ReviewDraftService);
    drafts.stash({ result: empty, date: '2026-11-26', meal: 'dinner', rows: [], nextKey: 0 });
    drafts.cancelPick();
    const { el } = await render();
    expect(el.textContent).toContain(da.review.noItemsTitle);
    // Opening /log afresh drops a stale review.
    drafts.stash({ result: empty, date: '2026-11-26', meal: 'dinner', rows: [], nextKey: 0 });
    const fresh = await render();
    expect(fresh.el.querySelector('textarea')).not.toBeNull();
    expect(drafts.draft()).toBeNull();
  });

  describe('voice tab', () => {
    const AI_ID = '66666666-6666-4666-8666-666666666666';
    const FOOD = '77777777-7777-4777-8777-777777777777';
    const macros = { kcal: 200, protein: 6, carbs: 40, fat: 2 };
    const oneItem: ParseResult = {
      aiRequestId: AI_ID,
      skipped: [],
      items: [
        {
          aiName: 'rugbrød',
          quantity: { grams: 90 },
          aiConfidence: 'high',
          needsReview: false,
          alternatives: [],
          match: {
            foodId: FOOD,
            name: 'Rugbrød',
            source: 'fcdb',
            score: 0.9,
            per100g: macros,
            computed: macros,
          },
        },
      ],
    };
    let stream: FakeStream;

    beforeEach(() => {
      FakeMediaRecorder.reset();
      stream = new FakeStream();
      vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
      vi.stubGlobal('AudioContext', FakeAudioContext);
      vi.stubGlobal('isSecureContext', true);
      setMediaDevices(() => Promise.resolve(stream));
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      setMediaDevices(undefined);
    });

    async function openVoice() {
      const r = await render();
      const tabs = [...r.el.querySelectorAll<HTMLElement>('[role=tab]')];
      tabs[0]!.click();
      r.fixture.detectChanges();
      return { ...r, tabs };
    }

    it('selects "Tal" and shows its panel; the photo tabs show theirs', async () => {
      const { el, fixture, tabs } = await openVoice();
      expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
      expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
      expect(tabs[0]?.getAttribute('aria-controls')).toBe('panel-voice');
      expect(el.querySelector('#panel-voice')?.getAttribute('aria-labelledby')).toBe('tab-voice');
      expect(el.querySelector('#panel-text')).toBeNull();
      tabs[1]!.click();
      fixture.detectChanges();
      expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
      expect(tabs[1]?.getAttribute('aria-controls')).toBe('panel-photo');
      expect(el.querySelector('#panel-photo')?.getAttribute('aria-labelledby')).toBe('tab-photo');
      expect(el.textContent).toContain(da.log.photo.intro);
      tabs[2]!.click();
      fixture.detectChanges();
      expect(el.querySelector('#panel-photoVoice')).not.toBeNull();
      expect(el.textContent).toContain(da.log.photo.introVoice);
    });

    it('photo + voice → review is saved with logSource photo_voice', async () => {
      installFakeCanvas();
      parseMedia.mockResolvedValue({ ...oneItem, transcript: 'kun halvdelen' });
      const { el, fixture, tabs } = await openVoice();
      tabs[2]!.click();
      fixture.detectChanges();
      const input = el.querySelector('[data-testid=camera-input]') as HTMLInputElement;
      Object.defineProperty(input, 'files', { configurable: true, value: [fakePhotoFile()] });
      input.dispatchEvent(new Event('change'));
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      const record = () => el.querySelector('[data-testid=record]') as HTMLButtonElement;
      record().click();
      await vi.advanceTimersByTimeAsync(1000);
      fixture.detectChanges();
      record().click();
      await vi.runAllTimersAsync();
      fixture.detectChanges();
      expect(parseMedia).toHaveBeenCalledWith(
        expect.objectContaining({
          image: expect.any(Blob),
          audio: expect.objectContaining({ filename: 'optagelse.webm' }),
          meal: 'dinner',
        }),
      );
      expect(el.querySelector('h1')?.textContent?.trim()).toBe(da.review.title);
      const save = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === da.review.save,
      )!;
      save.click();
      await vi.runAllTimersAsync();
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          aiRequestId: AI_ID,
          items: [expect.objectContaining({ foodId: FOOD, logSource: 'photo_voice' })],
        }),
      );
    });

    it('"Skriv i stedet" switches to the text tab and focuses the textarea', async () => {
      vi.stubGlobal('MediaRecorder', undefined);
      const { el, fixture } = await openVoice();
      (el.querySelector('[data-testid=record]') as HTMLButtonElement).click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      const write = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === da.log.voice.writeInstead,
      )!;
      write.click();
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      expect(el.querySelector('#panel-text')).not.toBeNull();
      expect(document.activeElement).toBe(el.querySelector('#log-text'));
    });

    it('voice → review: focus on the heading and saved with logSource voice', async () => {
      transcribe.mockResolvedValue({ transcript: 'to rugbrød', aiRequestId: AI_ID });
      parseText.mockResolvedValue(oneItem);
      const { el, fixture } = await openVoice();
      const record = () => el.querySelector('[data-testid=record]') as HTMLButtonElement;
      record().click();
      await vi.advanceTimersByTimeAsync(1000);
      fixture.detectChanges();
      record().click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(transcribe).toHaveBeenCalledWith(expect.any(Blob), 'optagelse.webm');
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      const find = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === da.log.voice.find,
      )!;
      find.click();
      await vi.runAllTimersAsync();
      fixture.detectChanges();
      expect(parseText).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'to rugbrød', aiRequestId: AI_ID, meal: 'dinner' }),
      );
      const h1 = el.querySelector('h1')!;
      expect(h1.textContent?.trim()).toBe(da.review.title);
      expect(document.activeElement).toBe(h1);

      const save = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === da.review.save,
      )!;
      save.click();
      await vi.runAllTimersAsync();
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          aiRequestId: AI_ID,
          items: [expect.objectContaining({ foodId: FOOD, logSource: 'voice' })],
        }),
      );
    });

    it('back from pick mode with a voice review keeps logSource voice and the voice tab', async () => {
      const drafts = TestBed.inject(ReviewDraftService);
      drafts.stash({
        result: empty,
        logSource: 'voice',
        date: '2026-11-26',
        meal: 'dinner',
        rows: [],
        nextKey: 0,
      });
      drafts.cancelPick();
      const { el, fixture } = await render();
      const retry = [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === da.review.tryAgain,
      )!;
      retry.click();
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(10);
      expect(el.querySelector('#panel-voice')).not.toBeNull();
      expect(document.activeElement).toBe(el.querySelector('[data-testid=record]'));
    });
  });
});
