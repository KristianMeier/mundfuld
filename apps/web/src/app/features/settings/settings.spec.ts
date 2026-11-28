import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Profile } from '@mundfuld/shared';
import { AccountService } from '../../core/api/account.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { da } from '../../shared/i18n/da';
import { ReviewDraftService } from '../log/review-draft';
import { Settings } from './settings';

// jsdom has no modal dialogs.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

describe('Settings', () => {
  const profile = signal<Profile | null | undefined>(undefined);
  const profiles = {
    profile,
    load: vi.fn(),
    patch: vi.fn(),
    clear: vi.fn(),
  };
  const account = {
    exportData: vi.fn(),
    deleteAccount: vi.fn(),
    sources: vi.fn(),
  };
  const auth = { signOut: vi.fn(), forgetSession: vi.fn() };
  const drafts = { clear: vi.fn() };
  const offlineQueue = { clear: vi.fn().mockResolvedValue(undefined) };
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    profile.set({
      kcalTarget: 2000,
      proteinGTarget: 120,
      autoSendTranscript: false,
      betaFeatures: [],
    });
    profiles.load.mockResolvedValue(profile());
    profiles.patch.mockImplementation(async (p: Partial<Profile>) => {
      profile.update((x) => (x ? { ...x, ...p } : x));
      return profile();
    });
    account.sources.mockResolvedValue([
      { name: 'fcdb', version: '6.1', doi: '10.11583/DTU.32312844', importedAt: '2026-11-26' },
    ]);
    account.deleteAccount.mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [
        provideRouter([]),
        { provide: ProfileService, useValue: profiles },
        { provide: AccountService, useValue: account },
        { provide: AuthService, useValue: auth },
        { provide: ReviewDraftService, useValue: drafts },
        { provide: OfflineQueueService, useValue: offlineQueue },
      ],
    }).compileComponents();
    const router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true) as never;
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  async function render() {
    const fixture = TestBed.createComponent(Settings);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    return { el, settle };
  }

  it('shows targets, theme, sources with licences and the disclaimer', async () => {
    const { el } = await render();
    expect(el.querySelector('[data-testid=goals-summary]')?.textContent).toContain('2.000 kcal');
    expect(el.querySelector('a[href="/goals"]')).not.toBeNull();
    expect(el.querySelector('[data-testid=theme-select]')).not.toBeNull();

    const fcdb = el.querySelector('[data-testid=fcdb-attribution]')!;
    expect(fcdb.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Marija Langwagen, Jette Jakobsen and Anders Poulsen: The Danish Food Composition Database, version 6.1, May 2026, National Food Institute, Technical University of Denmark. https://doi.org/10.11583/DTU.32312844 – licensed under CC BY 4.0.',
    );
    expect(
      fcdb.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]'),
    ).not.toBeNull();
    const off = el.querySelector('[data-testid=off-attribution]')!;
    expect(off.textContent).toContain('Data fra Open Food Facts');
    expect(
      off.querySelector('a[href="https://opendatacommons.org/licenses/odbl/1-0/"]'),
    ).not.toBeNull();
    expect(el.querySelector('[data-testid=dataset-version]')?.textContent).toContain('FCDB 6.1');

    expect(el.textContent).toContain(da.settings.disclaimer);
    expect(el.querySelector('a[href="/privatliv"]')).not.toBeNull();
  });

  it('turns "Send automatisk" on', async () => {
    const { el, settle } = await render();
    const toggle = el.querySelector<HTMLInputElement>('[data-testid=auto-send]')!;
    expect(toggle.checked).toBe(false);
    toggle.click();
    await settle();
    expect(profiles.patch).toHaveBeenCalledWith({ autoSendTranscript: true });
    expect(toggle.checked).toBe(true);
  });

  it('has a Beta-features section with one switch per feature (title + description)', async () => {
    const { el } = await render();
    const section = el.querySelector('[data-testid=beta-section]')!;
    expect(section.querySelector('h2')?.textContent).toContain(da.beta.title);
    expect(section.textContent).toContain(da.beta.features.garmin.title);
    expect(section.textContent).toContain(da.beta.features.garmin.description);
    const toggle = section.querySelector<HTMLInputElement>('[data-testid=beta-garmin]')!;
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.checked).toBe(false);
  });

  it('switches the Garmin beta on and off on the server', async () => {
    const { el, settle } = await render();
    const toggle = el.querySelector<HTMLInputElement>('[data-testid=beta-garmin]')!;
    toggle.click();
    await settle();
    expect(profiles.patch).toHaveBeenCalledWith({ betaFeatures: ['garmin'] });
    expect(toggle.checked).toBe(true);
    toggle.click();
    await settle();
    expect(profiles.patch).toHaveBeenLastCalledWith({ betaFeatures: [] });
    expect(toggle.checked).toBe(false);
  });

  it('reverts the beta switch if saving fails', async () => {
    profiles.patch.mockRejectedValueOnce(new Error('offline'));
    const { el, settle } = await render();
    const toggle = el.querySelector<HTMLInputElement>('[data-testid=beta-garmin]')!;
    toggle.click();
    await settle();
    expect(toggle.checked).toBe(false);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.common.genericError);
  });

  it('reverts the toggle and shows a message if saving fails', async () => {
    profiles.patch.mockRejectedValueOnce(new Error('offline'));
    const { el, settle } = await render();
    const toggle = el.querySelector<HTMLInputElement>('[data-testid=auto-send]')!;
    toggle.click();
    await settle();
    expect(toggle.checked).toBe(false);
    expect(el.querySelector('[role=alert]')?.textContent).toContain(da.common.genericError);
  });

  it('downloads the export as mundfuld-data-YYYY-MM-DD.json', async () => {
    const blob = new Blob(['{}'], { type: 'application/json' });
    account.exportData.mockResolvedValue({ blob, fileName: 'mundfuld-data-2026-11-26.json' });
    const createUrl = vi.fn(() => 'blob:x');
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = vi.fn();
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(this.download);
    });
    const { el, settle } = await render();
    el.querySelector<HTMLButtonElement>('[data-testid=export]')!.click();
    await settle();
    expect(account.exportData).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(createUrl).toHaveBeenCalledWith(blob);
    expect(clicks).toEqual(['mundfuld-data-2026-11-26.json']);
  });

  it('only deletes after typing SLET, then clears state and goes to /login', async () => {
    const { el, settle } = await render();
    el.querySelector<HTMLButtonElement>('[data-testid=delete-open]')!.click();
    await settle();
    const input = el.querySelector<HTMLInputElement>('[data-testid=delete-input]')!;
    const confirm = el.querySelector<HTMLButtonElement>('[data-testid=delete-confirm]')!;
    expect(confirm.disabled).toBe(true);

    input.value = 'slet';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(confirm.disabled).toBe(true);

    input.value = 'SLET';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(confirm.disabled).toBe(false);
    confirm.click();
    await settle();

    expect(account.deleteAccount).toHaveBeenCalledTimes(1);
    expect(auth.forgetSession).toHaveBeenCalled();
    expect(profiles.clear).toHaveBeenCalled();
    expect(drafts.clear).toHaveBeenCalled();
    expect(offlineQueue.clear).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { slettet: 1 } });
  });

  it('keeps the user signed in and shows the error if deletion fails', async () => {
    account.deleteAccount.mockRejectedValueOnce(new Error('offline'));
    const { el, settle } = await render();
    el.querySelector<HTMLButtonElement>('[data-testid=delete-open]')!.click();
    await settle();
    const input = el.querySelector<HTMLInputElement>('[data-testid=delete-input]')!;
    input.value = 'SLET';
    input.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLButtonElement>('[data-testid=delete-confirm]')!.click();
    await settle();
    expect(auth.forgetSession).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(el.querySelector('dialog [role=alert]')?.textContent).toContain(da.common.genericError);
  });

  it('logs out and clears in-memory state', async () => {
    const { el, settle } = await render();
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.includes(da.settings.logout))!
      .click();
    await settle();
    expect(auth.signOut).toHaveBeenCalled();
    expect(profiles.clear).toHaveBeenCalled();
    expect(drafts.clear).toHaveBeenCalled();
    // Beta "offline": the queued logs (health data) never outlive the session.
    expect(offlineQueue.clear).toHaveBeenCalled();
  });
});
