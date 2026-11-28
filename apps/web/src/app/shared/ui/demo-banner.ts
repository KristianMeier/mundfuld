import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AccountService } from '../../core/api/account.service';
import { apiErrorMessage } from '../../core/api/diary.service';
import { PlaceService } from '../../core/api/places.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { ReviewDraftService } from '../../features/log/review-draft';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { da } from '../i18n/da';

/**
 * F12: shown on every page while logged in as a demo user. "Opret rigtig konto" deletes the
 * demo user and its data right away (same DELETE /api/me as "Slet konto") and opens sign-up –
 * the demo data is not carried over to the real account.
 */
@Component({
  selector: 'app-demo-banner',
  template: `
    @if (auth.isDemo()) {
      <aside
        class="border-b border-[var(--color-line)] bg-[var(--color-surface-raised)]"
        aria-label="Demo"
        data-testid="demo-banner"
      >
        <div
          class="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-1.5 text-sm md:px-8"
        >
          <p class="font-semibold">{{ t.banner }}</p>
          <button
            type="button"
            class="link min-h-11"
            [disabled]="busy()"
            [attr.aria-describedby]="'demo-create-hint'"
            (click)="createAccount()"
          >
            {{ busy() ? t.ending : t.createAccount }}
          </button>
          <p id="demo-create-hint" class="sr-only">{{ t.createAccountHint }}</p>
          @if (error()) {
            <p class="alert w-full" role="alert">{{ error() }}</p>
          }
        </div>
      </aside>
    }
  `,
})
export class DemoBanner {
  protected readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly profiles = inject(ProfileService);
  private readonly drafts = inject(ReviewDraftService);
  private readonly offlineQueue = inject(OfflineQueueService);
  private readonly places = inject(PlaceService);
  private readonly router = inject(Router);

  protected readonly t = da.demo;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async createAccount(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.account.deleteAccount();
      this.auth.forgetSession();
      this.profiles.clear();
      this.drafts.clear();
      void this.offlineQueue.clear().catch(() => undefined);
      this.places.clear();
      await this.router.navigateByUrl('/signup');
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
