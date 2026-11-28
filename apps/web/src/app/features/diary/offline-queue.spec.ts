import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ParseResult, Profile } from '@mundfuld/shared';
import { LogService } from '../../core/api/log.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { resetOnline, setOnline } from '../../core/offline/fake-network.testing';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { INDEXED_DB } from '../../core/offline/offline-store';
import { da } from '../../shared/i18n/da';
import { OfflineQueue } from './offline-queue';

const result: ParseResult = { aiRequestId: 'r1', items: [], skipped: [], noFoodReason: 'x' };

describe('OfflineQueue in the diary (beta "offline")', () => {
  const parseText = vi.fn();
  const profile = signal<Profile | null>({
    kcalTarget: null,
    proteinGTarget: null,
    autoSendTranscript: false,
    betaFeatures: ['offline'],
  });

  beforeEach(async () => {
    parseText.mockReset();
    setOnline(false);
    await TestBed.configureTestingModule({
      imports: [OfflineQueue],
      providers: [
        provideRouter([]),
        { provide: INDEXED_DB, useValue: null },
        { provide: AuthService, useValue: { user: signal({ id: 'u1' }) } },
        { provide: ProfileService, useValue: { profile } },
        { provide: LogService, useValue: { parseText, parseMedia: vi.fn() } },
      ],
    }).compileComponents();
  });
  afterEach(() => resetOnline());

  async function render() {
    const fixture = TestBed.createComponent(OfflineQueue);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const enqueue = (text: string) =>
    TestBed.inject(OfflineQueueService).enqueue({
      kind: 'text',
      text,
      date: '2026-11-27',
      localTime: '2026-11-27T19:30',
    });

  it('shows nothing when the queue is empty', async () => {
    const { el } = await render();
    expect(el.querySelector('[data-testid=offline-queue]')).toBeNull();
  });

  it('lists waiting logs with a count; sent ones link to the review', async () => {
    const first = await enqueue('to rugbrød');
    await enqueue('en kop kaffe');
    const { el, fixture } = await render();
    expect(el.querySelector('[data-testid=offline-count]')?.textContent?.trim()).toBe(
      da.offline.count(2),
    );
    expect(el.textContent).toContain('“to rugbrød”');
    expect(el.querySelectorAll('[data-testid=queued-status]')[0]?.textContent?.trim()).toBe(
      da.offline.waiting,
    );
    expect(el.querySelector('[data-testid=queued-review]')).toBeNull();

    parseText.mockResolvedValueOnce(result).mockResolvedValueOnce({ ...result, aiRequestId: 'r2' });
    setOnline(true);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelectorAll('[data-testid=queued-review]')).toHaveLength(2);
    });
    const link = el.querySelector<HTMLAnchorElement>('[data-testid=queued-review]')!;
    // 19:30 = dinner (the meal of the moment it was logged, not of now).
    expect(link.getAttribute('href')).toBe(`/log?ko=${first.id}&dato=2026-11-27&maaltid=dinner`);
    expect(el.querySelector('[data-testid=queued-status]')?.textContent?.trim()).toBe(
      da.offline.ready,
    );
  });

  it('shows the AI-limit message on an item that stays in the queue', async () => {
    await enqueue('kaffe');
    parseText.mockRejectedValue(
      new HttpErrorResponse({
        status: 429,
        error: { error: { code: 'RATE_LIMITED', message: 'Grænsen er nået.' } },
      }),
    );
    setOnline(true);
    const { el, fixture } = await render();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid=queued-error]')?.textContent?.trim()).toBe(
        da.offline.rateLimited('Grænsen er nået.'),
      );
    });
    expect(el.querySelector('[data-testid=queued-status]')?.textContent?.trim()).toBe(
      da.offline.waiting,
    );
  });

  it('"Fjern" deletes an item', async () => {
    await enqueue('kaffe');
    const { el, fixture } = await render();
    el.querySelector<HTMLButtonElement>('[data-testid=queued-remove]')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid=offline-queue]')).toBeNull();
    });
  });
});
