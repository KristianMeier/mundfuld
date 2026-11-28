import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import {
  type CreatedInvitation,
  HOUSEHOLD_MAX_MEMBERS,
  type HouseholdResponse,
} from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { HouseholdService, invitationLink } from '../../core/api/household.service';
import { formatDayDa, localDateString } from '../../shared/format/date';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';

/** "Udløber fredag 4. december" from an ISO timestamp, in the user's local time zone. */
export function expiryDay(iso: string): string {
  return formatDayDa(localDateString(new Date(iso)));
}

/**
 * Indstillinger → "Husstand" (beta "household", TODO 8.6): who is in the household (first
 * names), make/withdraw single-use invitation links, and leave at any time.
 */
@Component({
  selector: 'app-household-settings',
  imports: [Icon],
  template: `
    <section aria-labelledby="household-h" data-testid="household-settings">
      <h2 id="household-h" class="muted mb-2 px-1 text-sm font-semibold">{{ t.title }}</h2>
      <div class="group">
        <div class="group-row items-start">
          <span class="icon-well"><app-icon name="users" [size]="18" /></span>
          <div class="flex min-w-0 flex-1 flex-col gap-2 pt-1.5">
            <p class="text-sm">{{ t.intro }}</p>
            @if (data(); as d) {
              @if (others().length === 0) {
                <p class="muted text-sm" data-testid="household-empty">
                  {{ d.household ? t.alone : t.none }}
                </p>
              }
              @if (d.household) {
                <ul class="flex flex-col gap-1" [attr.aria-label]="t.members">
                  @for (m of d.household.members; track m.id) {
                    <li class="font-semibold" data-role="member">
                      {{ m.isMe ? t.me(m.firstName) : m.firstName }}
                    </li>
                  }
                </ul>
              }
              <p class="muted text-sm">{{ t.shown }}</p>
            } @else if (!error()) {
              <p class="muted text-sm">{{ t.loading }}</p>
            }
          </div>
        </div>

        @if (created(); as c) {
          <div class="group-row flex-col items-stretch gap-2" data-testid="invitation-link">
            <label class="label" for="household-link">{{ t.linkLabel }}</label>
            <input
              id="household-link"
              class="input text-sm"
              readonly
              [value]="link(c)"
              (focus)="$any($event.target).select()"
            />
            <p class="muted text-sm">{{ t.linkHint(expiry(c.expiresAt)) }}</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="btn-secondary px-4" (click)="copy(c)">
                <app-icon name="copy" [size]="16" />{{ t.copy }}
              </button>
              @if (canShare) {
                <button type="button" class="btn-secondary px-4" (click)="shareLink(c)">
                  <app-icon name="externalLink" [size]="16" />{{ t.share }}
                </button>
              }
            </div>
          </div>
        }

        @if (data()?.invitations?.length) {
          @for (inv of data()?.invitations; track inv.id) {
            <div class="group-row text-sm" data-role="open-invitation">
              <span class="icon-well"><app-icon name="clock" [size]="18" /></span>
              <span class="muted flex-1">{{ t.linkExpires(expiry(inv.expiresAt)) }}</span>
              <button
                type="button"
                class="btn-quiet text-[15px]"
                [disabled]="busy()"
                (click)="revoke(inv.id)"
              >
                {{ t.revoke }}
              </button>
            </div>
          }
        }

        <button
          type="button"
          class="group-row"
          [disabled]="busy() || full()"
          (click)="invite()"
          data-testid="household-invite"
        >
          <span class="icon-well"><app-icon name="plus" [size]="18" /></span>
          <span class="flex-1 font-semibold">{{ busy() ? t.inviting : t.invite }}</span>
        </button>

        @if (data()?.household) {
          <button
            type="button"
            class="group-row text-[var(--color-danger)]"
            [disabled]="busy()"
            (click)="leave()"
            data-testid="household-leave"
          >
            <span
              class="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-danger)]/10"
              ><app-icon name="logOut" [size]="18"
            /></span>
            <span class="flex-1 font-semibold">{{ t.leave }}</span>
          </button>
        }
      </div>
      <p class="sr-only" aria-live="polite">{{ status() }}</p>
      @if (error()) {
        <p class="alert mt-2" role="alert">{{ error() }}</p>
      }
    </section>
  `,
})
export class HouseholdSettings {
  private readonly api = inject(HouseholdService);
  private readonly doc = inject(DOCUMENT);

  protected readonly t = da.household;
  protected readonly data = signal<HouseholdResponse | null>(null);
  protected readonly created = signal<CreatedInvitation | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly status = signal('');
  protected readonly others = computed(
    () => this.data()?.household?.members.filter((m) => !m.isMe) ?? [],
  );
  protected readonly full = computed(
    () => (this.data()?.household?.members.length ?? 0) >= HOUSEHOLD_MAX_MEMBERS,
  );
  protected readonly canShare =
    typeof (this.doc.defaultView?.navigator as Navigator | undefined)?.share === 'function';

  constructor() {
    void this.load();
  }

  protected expiry(iso: string): string {
    return expiryDay(iso);
  }

  protected link(c: CreatedInvitation): string {
    return invitationLink(this.doc.location.origin, c.token);
  }

  private async load(): Promise<void> {
    try {
      this.data.set(await this.api.get());
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      await this.load();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected invite(): Promise<void> {
    return this.run(async () => {
      this.created.set(await this.api.invite());
    });
  }

  protected revoke(id: string): Promise<void> {
    return this.run(async () => {
      await this.api.revoke(id);
      this.created.set(null);
      this.status.set(this.t.revoked);
    });
  }

  protected leave(): Promise<void> {
    if (!this.doc.defaultView?.confirm(this.t.leaveConfirm)) return Promise.resolve();
    return this.run(async () => {
      await this.api.leave();
      this.created.set(null);
      this.status.set(this.t.left);
    });
  }

  protected async copy(c: CreatedInvitation): Promise<void> {
    try {
      await this.doc.defaultView?.navigator.clipboard.writeText(this.link(c));
      this.status.set(this.t.copied);
    } catch {
      // No clipboard permission: the field is selectable, so the user can copy by hand.
      this.doc.querySelector<HTMLInputElement>('#household-link')?.select();
    }
  }

  protected async shareLink(c: CreatedInvitation): Promise<void> {
    try {
      await this.doc.defaultView?.navigator.share({ text: this.t.shareText, url: this.link(c) });
    } catch {
      // Cancelled by the user.
    }
  }
}
