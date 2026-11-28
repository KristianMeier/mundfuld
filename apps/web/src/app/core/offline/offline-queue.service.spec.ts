import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ParseResult, Profile } from '@mundfuld/shared';
import { IDBFactory } from 'fake-indexeddb';
import { LogService } from '../api/log.service';
import { ProfileService } from '../api/profile.service';
import { AuthService } from '../auth/auth.service';
import { da } from '../../shared/i18n/da';
import { OfflineQueueService } from './offline-queue.service';
import { INDEXED_DB, createIdbStore } from './offline-store';
import { setOnline, resetOnline } from './fake-network.testing';

function result(id: string): ParseResult {
  return { aiRequestId: id, items: [], skipped: [], noFoodReason: 'Ingen mad.' };
}

function apiError(status: number, code: string, message = 'Fejl.'): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { error: { code, message } } });
}

/** A promise the test resolves or rejects by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('OfflineQueueService (beta "offline")', () => {
  let idb: IDBFactory;
  const user = signal<{ id: string } | null>({ id: 'u1' });
  const profile = signal<Profile | null>(null);
  const parseText = vi.fn();
  const parseMedia = vi.fn();

  beforeEach(() => {
    idb = new IDBFactory();
    user.set({ id: 'u1' });
    profile.set({
      kcalTarget: null,
      proteinGTarget: null,
      autoSendTranscript: false,
      betaFeatures: ['offline'],
    });
    parseText.mockReset();
    parseMedia.mockReset();
    setOnline(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: INDEXED_DB, useValue: idb },
        { provide: AuthService, useValue: { user } },
        { provide: ProfileService, useValue: { profile } },
        { provide: LogService, useValue: { parseText, parseMedia } },
      ],
    });
  });
  afterEach(() => resetOnline());

  const text = (t: string) =>
    ({ kind: 'text', text: t, date: '2026-11-28', localTime: '2026-11-28T08:15' }) as const;

  it('keeps text in IndexedDB while offline and sends nothing', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    const item = await queue.enqueue({ ...text('to rugbrød'), meal: 'lunch' });

    expect(parseText).not.toHaveBeenCalled();
    expect(queue.items()).toHaveLength(1);
    expect(queue.items()[0]).toMatchObject({ userId: 'u1', status: 'waiting', meal: 'lunch' });
    // It is really on the device (a new page load reads it back).
    const stored = await createIdbStore(idb).get(item.id);
    expect(stored?.text).toBe('to rugbrød');
  });

  it('sends the queue ONE BY ONE when the browser is online again', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    await queue.enqueue(text('kaffe'));
    await queue.enqueue(text('en banan'));
    const first = deferred<ParseResult>();
    parseText.mockReturnValueOnce(first.promise).mockResolvedValueOnce(result('r2'));

    setOnline(true);
    await vi.waitFor(() => expect(parseText).toHaveBeenCalledTimes(1));
    expect(parseText).toHaveBeenCalledWith({ text: 'kaffe', localTime: '2026-11-28T08:15' });
    expect(queue.sending()).toBe(queue.items()[0]!.id);
    first.resolve(result('r1'));

    await vi.waitFor(() => expect(queue.items().every((i) => i.status === 'ready')).toBe(true));
    expect(parseText).toHaveBeenCalledTimes(2);
    expect(queue.items().map((i) => i.result?.aiRequestId)).toEqual(['r1', 'r2']);
    expect(queue.sending()).toBeNull();
  });

  it('sends a compressed photo through the same parse endpoint and drops it afterwards', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], { type: 'image/jpeg' });
    const item = await queue.enqueue({
      kind: 'photo',
      image,
      date: '2026-11-28',
      localTime: '2026-11-28T12:00',
    });
    parseMedia.mockResolvedValue(result('r1'));

    setOnline(true);
    await vi.waitFor(() => expect(queue.items()[0]?.status).toBe('ready'));
    const sent = parseMedia.mock.calls[0]![0] as { image: Blob; localTime: string };
    expect(sent.localTime).toBe('2026-11-28T12:00');
    expect(sent.image.size).toBe(6);
    expect(sent.image.type).toBe('image/jpeg');
    expect((await createIdbStore(idb).get(item.id))?.image).toBeUndefined();
  });

  it('keeps an item that hits the AI limit in the queue with a message and stops', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    await queue.enqueue(text('kaffe'));
    await queue.enqueue(text('te'));
    parseText.mockRejectedValue(apiError(429, 'RATE_LIMITED', 'Du har brugt dagens AI-kald.'));

    setOnline(true);
    await vi.waitFor(() => expect(queue.items()[0]?.error).toBeTruthy());
    // The second item is not tried: it would hit the same limit.
    expect(parseText).toHaveBeenCalledTimes(1);
    expect(queue.items()[0]).toMatchObject({
      status: 'waiting',
      errorCode: 'RATE_LIMITED',
      error: da.offline.rateLimited('Du har brugt dagens AI-kald.'),
    });
    expect(queue.items()[1]?.status).toBe('waiting');
  });

  it('leaves the item untouched when there is still no answer (status 0)', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    await queue.enqueue(text('kaffe'));
    parseText.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    setOnline(true);
    await vi.waitFor(() => expect(parseText).toHaveBeenCalled());
    await queue.flush();
    expect(queue.items()[0]).toMatchObject({ status: 'waiting' });
    expect(queue.items()[0]?.error).toBeUndefined();
  });

  it('marks a refused item as failed; "Prøv igen" sends it again', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    const item = await queue.enqueue(text('kaffe'));
    parseText.mockRejectedValueOnce(apiError(502, 'AI_FAILED', 'AI er nede.'));
    setOnline(true);
    await vi.waitFor(() => expect(queue.items()[0]?.status).toBe('failed'));
    expect(queue.items()[0]?.error).toBe('AI er nede.');

    parseText.mockResolvedValueOnce(result('r1'));
    await queue.retry(item.id);
    expect(queue.items()[0]).toMatchObject({ status: 'ready' });
    expect(queue.items()[0]?.error).toBeUndefined();
  });

  it('does not send anything while the beta switch is off', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    await queue.enqueue(text('kaffe'));
    profile.set({ ...profile()!, betaFeatures: [] });
    setOnline(true);
    await queue.refresh();
    expect(parseText).not.toHaveBeenCalled();
  });

  it('is per user: another user neither sees nor sends the items', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    const item = await queue.enqueue(text('kaffe'));
    user.set({ id: 'u2' });
    await queue.refresh();
    expect(queue.items()).toEqual([]);
    expect(await queue.get(item.id)).toBeUndefined();
    setOnline(true);
    await queue.refresh();
    expect(parseText).not.toHaveBeenCalled();
  });

  it('clear() deletes the whole queue from the device (logout, account deletion)', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    await queue.enqueue(text('kaffe'));
    await queue.clear();
    expect(queue.items()).toEqual([]);
    expect(await createIdbStore(idb).all()).toEqual([]);
  });

  it('drops a send that finishes after the queue was cleared', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    await queue.enqueue(text('kaffe'));
    const pending = deferred<ParseResult>();
    parseText.mockReturnValue(pending.promise);
    setOnline(true);
    await vi.waitFor(() => expect(parseText).toHaveBeenCalled());
    await queue.clear();
    pending.resolve(result('r1'));
    await queue.flush();
    expect(await createIdbStore(idb).all()).toEqual([]);
  });

  it('removes the item once its review is saved', async () => {
    const queue = TestBed.inject(OfflineQueueService);
    await queue.enqueue(text('kaffe'));
    parseText.mockResolvedValue(result('r1'));
    setOnline(true);
    await vi.waitFor(() => expect(queue.items()[0]?.status).toBe('ready'));
    await queue.removeByAiRequestId('r1');
    expect(queue.items()).toEqual([]);
    expect(await createIdbStore(idb).all()).toEqual([]);
  });
});
