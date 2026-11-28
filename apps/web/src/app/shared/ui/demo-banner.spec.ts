import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AccountService } from '../../core/api/account.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { ReviewDraftService } from '../../features/log/review-draft';
import { da } from '../i18n/da';
import { DemoBanner } from './demo-banner';

describe('DemoBanner (F12)', () => {
  const isDemo = signal(false);
  const forgetSession = vi.fn();
  const deleteAccount = vi.fn();
  const clearProfile = vi.fn();
  const clearDraft = vi.fn();
  const clearQueue = vi.fn().mockResolvedValue(undefined);

  beforeEach(async () => {
    isDemo.set(false);
    deleteAccount.mockReset().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [DemoBanner],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isDemo, forgetSession } },
        { provide: AccountService, useValue: { deleteAccount } },
        { provide: ProfileService, useValue: { clear: clearProfile } },
        { provide: ReviewDraftService, useValue: { clear: clearDraft } },
        { provide: OfflineQueueService, useValue: { clear: clearQueue } },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  function setup() {
    const fixture = TestBed.createComponent(DemoBanner);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('is hidden for normal users', () => {
    const { el } = setup();
    expect(el.querySelector('[data-testid=demo-banner]')).toBeNull();
  });

  it('says the data is deleted after 24 hours', () => {
    isDemo.set(true);
    const { el } = setup();
    expect(el.textContent).toContain(da.demo.banner);
    expect(el.textContent).toContain(da.demo.createAccount);
  });

  it('"Opret rigtig konto" deletes the demo and opens sign-up', async () => {
    isDemo.set(true);
    const { fixture, el } = setup();
    (el.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(deleteAccount).toHaveBeenCalled();
    expect(forgetSession).toHaveBeenCalled();
    expect(clearProfile).toHaveBeenCalled();
    expect(clearDraft).toHaveBeenCalled();
    expect(clearQueue).toHaveBeenCalled();
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/signup');
  });
});
