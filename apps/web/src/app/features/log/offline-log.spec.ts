import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ParseResult, Profile } from '@mundfuld/shared';
import { DiaryService, FoodService } from '../../core/api/diary.service';
import { LogService } from '../../core/api/log.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { resetOnline, setOnline } from '../../core/offline/fake-network.testing';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { INDEXED_DB } from '../../core/offline/offline-store';
import { da } from '../../shared/i18n/da';
import { fakePhotoFile, installFakeCanvas } from './fake-image.testing';
import { Log } from './log';

const AI_ID = '44444444-4444-4444-8444-444444444444';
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

describe('Log without net (beta "offline", TODO 8.12)', () => {
  const parseText = vi.fn();
  const parseMedia = vi.fn();
  const add = vi.fn();
  const profile = signal<Profile | null>(null);

  beforeEach(async () => {
    parseText.mockReset();
    parseMedia.mockReset();
    add.mockReset().mockResolvedValue([]);
    profile.set({
      kcalTarget: null,
      proteinGTarget: null,
      autoSendTranscript: false,
      betaFeatures: ['offline'],
    });
    setOnline(false);
    await TestBed.configureTestingModule({
      imports: [Log],
      providers: [
        provideRouter([]),
        // No IndexedDB here: the in-memory store (the IndexedDB one has its own spec).
        { provide: INDEXED_DB, useValue: null },
        { provide: AuthService, useValue: { user: signal({ id: 'u1' }) } },
        { provide: LogService, useValue: { parseText, parseMedia, transcribe: vi.fn() } },
        { provide: DiaryService, useValue: { add } },
        { provide: ProfileService, useValue: { profile } },
        { provide: FoodService, useValue: { detail: vi.fn() } },
      ],
    }).compileComponents();
  });
  afterEach(() => {
    resetOnline();
    vi.restoreAllMocks();
  });

  async function render(params: Record<string, string> = {}) {
    const fixture = TestBed.createComponent(Log);
    fixture.componentRef.setInput('dato', '2026-11-26');
    for (const [k, v] of Object.entries(params)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const type = (text: string) => {
      const ta = el.querySelector('textarea') as HTMLTextAreaElement;
      ta.value = text;
      ta.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = async () => {
      (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
      await vi.waitFor(() => expect(TestBed.inject(OfflineQueueService).items().length).toBe(1));
      await settle();
    };
    const tab = (i: number) => {
      el.querySelectorAll<HTMLElement>('[role=tab]')[i]!.click();
      fixture.detectChanges();
    };
    return { fixture, el, type, submit, settle, tab };
  }

  it('queues text while offline with "Gemt – sendes, når du er online"', async () => {
    const { el, type, submit } = await render({ maaltid: 'dinner' });
    expect(el.querySelector('[data-testid=offline-hint]')?.textContent).toContain(
      da.offline.offlineHint,
    );
    type('to rugbrød med leverpostej');
    await submit();

    expect(parseText).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid=step]')?.textContent?.trim()).toBe(da.offline.queued);
    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('');
    const [item] = TestBed.inject(OfflineQueueService).items();
    expect(item).toMatchObject({
      kind: 'text',
      text: 'to rugbrød med leverpostej',
      date: '2026-11-26',
      meal: 'dinner',
      status: 'waiting',
    });
    // Nothing reaches the diary without review.
    expect(add).not.toHaveBeenCalled();
  });

  it('queues the text when "online" gives no answer (status 0)', async () => {
    setOnline(true);
    parseText.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const { el, type, submit } = await render();
    expect(el.querySelector('[data-testid=offline-hint]')).toBeNull();
    type('kaffe');
    await submit();
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(el.querySelector('[data-testid=step]')?.textContent?.trim()).toBe(da.offline.queued);
  });

  it('works as before when the beta switch is off', async () => {
    profile.set({ ...profile()!, betaFeatures: [] });
    parseText.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const { el, type, settle } = await render();
    expect(el.querySelector('[data-testid=offline-hint]')).toBeNull();
    type('kaffe');
    (el.querySelector('button[type=submit]') as HTMLButtonElement).click();
    await settle();
    expect(parseText).toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.common.networkError);
    expect(TestBed.inject(OfflineQueueService).items()).toEqual([]);
  });

  it('"Tal" says clearly that voice needs the net and offers to write instead', async () => {
    const { el, tab, fixture } = await render();
    tab(0);
    const notice = el.querySelector('[data-testid=voice-offline]');
    expect(notice?.textContent).toContain(da.offline.voiceNeedsNet);
    expect(el.querySelector('[data-testid=record]')?.getAttribute('aria-disabled')).toBe('true');
    const write = [...notice!.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === da.offline.writeInstead,
    )!;
    write.click();
    fixture.detectChanges();
    expect(el.querySelector('#panel-text')).not.toBeNull();
  });

  it('queues a compressed photo on "Billede" and keeps the comment out on "Billede + tale"', async () => {
    installFakeCanvas();
    const { el, tab, settle } = await render();
    tab(1);
    const input = el.querySelector('[data-testid=gallery-input]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { configurable: true, value: [fakePhotoFile()] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(el.querySelector('[data-testid=find]')).not.toBeNull());
    (el.querySelector('[data-testid=find]') as HTMLButtonElement).click();
    const queue = TestBed.inject(OfflineQueueService);
    await vi.waitFor(() => expect(queue.items().length).toBe(1));
    await settle();

    expect(parseMedia).not.toHaveBeenCalled();
    expect(queue.items()[0]).toMatchObject({ kind: 'photo', date: '2026-11-26' });
    expect(queue.items()[0]?.image?.type).toBe('image/jpeg');
    expect(el.querySelector('[data-testid=step]')?.textContent?.trim()).toBe(da.offline.queued);
    expect(el.querySelector('[data-testid=preview]')).toBeNull();

    tab(2);
    const input2 = el.querySelector('[data-testid=camera-input]') as HTMLInputElement;
    Object.defineProperty(input2, 'files', { configurable: true, value: [fakePhotoFile()] });
    input2.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(el.querySelector('[data-testid=record]')).not.toBeNull());
    await settle();
    expect(el.querySelector('[data-testid=offline-hint]')?.textContent).toContain(
      da.offline.commentNeedsNet,
    );
    expect(el.querySelector('[data-testid=record]')?.getAttribute('aria-disabled')).toBe('true');
  });

  it('?ko=<id> opens the review of a sent item; saving removes it from the queue', async () => {
    setOnline(true);
    parseText.mockResolvedValue(oneItem);
    const queue = TestBed.inject(OfflineQueueService);
    const item = await queue.enqueue({
      kind: 'text',
      text: 'rugbrød',
      date: '2026-11-26',
      localTime: '2026-11-26T12:00',
    });
    await vi.waitFor(() => expect(queue.items()[0]?.status).toBe('ready'));

    const { el, settle } = await render({ ko: item.id, maaltid: 'lunch' });
    await vi.waitFor(() =>
      expect(el.querySelector('h1')?.textContent?.trim()).toBe(da.review.title),
    );
    await settle();
    const save = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === da.review.save,
    )!;
    save.click();
    await vi.waitFor(() => expect(queue.items()).toEqual([]));
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-11-26',
        meal: 'lunch',
        aiRequestId: AI_ID,
        items: [expect.objectContaining({ foodId: FOOD, logSource: 'text' })],
      }),
    );
  });

  it('?ko=<unknown> says the log no longer exists', async () => {
    setOnline(true);
    const { el } = await render({ ko: 'nope' });
    await vi.waitFor(() =>
      expect(el.querySelector('[role=alert]')?.textContent).toContain(da.offline.notFound),
    );
  });
});
