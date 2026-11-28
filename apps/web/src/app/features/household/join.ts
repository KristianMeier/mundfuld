import { DOCUMENT } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InvitationToken, type InvitationPreview } from '@mundfuld/shared';
import { apiErrorMessage } from '../../core/api/diary.service';
import { HouseholdService } from '../../core/api/household.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';
import { expiryDay } from './household-settings';

type State =
  | { kind: 'loading' }
  | { kind: 'login' }
  | { kind: 'invalid'; message: string }
  | { kind: 'preview'; token: string; preview: InvitationPreview }
  | { kind: 'joined' }
  | { kind: 'declined' };

/**
 * /husstand#<token> (beta "household", TODO 8.6): the invitee's half of "both must accept".
 * The token is in the fragment, so it never reaches a server log or a Referer header; it is
 * removed from the address bar as soon as it is read.
 */
@Component({
  selector: 'app-household-join',
  imports: [RouterLink, Icon],
  template: `
    <main class="page max-w-[560px]">
      <header>
        <h1 class="title">{{ t.joinTitle }}</h1>
      </header>
      @switch (state().kind) {
        @case ('loading') {
          <p class="muted">{{ da.common.loading }}</p>
        }
        @case ('login') {
          <p>{{ t.loginFirst }}</p>
          <div class="flex gap-3">
            <a class="btn-primary w-auto px-6" routerLink="/login">{{ t.toLogin }}</a>
            <a class="btn-secondary px-6" routerLink="/signup">{{ t.toSignup }}</a>
          </div>
        }
        @case ('invalid') {
          <p class="alert" role="alert">{{ message() }}</p>
          <a class="btn-secondary w-auto px-6" routerLink="/">{{ t.toDiary }}</a>
        }
        @case ('preview') {
          @if (preview(); as p) {
            <div class="card flex flex-col gap-4">
              <span class="icon-well size-12 rounded-2xl"
                ><app-icon name="users" [size]="22"
              /></span>
              <p class="text-lg font-semibold" data-testid="join-text">
                {{ t.joinText(p.inviterFirstName, p.memberCount) }}
              </p>
              <p class="muted text-sm">{{ t.joinWhat }}</p>
              <p class="muted text-sm">{{ t.linkExpires(expiry(p.expiresAt)) }}</p>
              @if (error()) {
                <p class="alert" role="alert">{{ error() }}</p>
              }
              <div class="flex flex-wrap gap-3">
                <button
                  type="button"
                  class="btn-primary w-auto px-6"
                  [disabled]="busy()"
                  (click)="accept()"
                  data-testid="join-accept"
                >
                  {{ busy() ? da.common.loading : t.accept }}
                </button>
                <button type="button" class="btn-secondary px-6" (click)="decline()">
                  {{ t.decline }}
                </button>
              </div>
            </div>
          }
        }
        @case ('joined') {
          <p role="status" data-testid="join-done">{{ t.joined }}</p>
          <a class="btn-primary w-auto px-6" routerLink="/">{{ t.toDiary }}</a>
        }
        @case ('declined') {
          <p role="status">{{ t.declined }}</p>
          <a class="btn-secondary w-auto px-6" routerLink="/">{{ t.toDiary }}</a>
        }
      }
    </main>
  `,
})
export class HouseholdJoin {
  private readonly api = inject(HouseholdService);
  private readonly auth = inject(AuthService);
  private readonly profiles = inject(ProfileService);
  private readonly doc = inject(DOCUMENT);

  protected readonly da = da;
  protected readonly t = da.household;
  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    void this.start();
  }

  protected preview(): InvitationPreview | null {
    const s = this.state();
    return s.kind === 'preview' ? s.preview : null;
  }

  protected message(): string {
    const s = this.state();
    return s.kind === 'invalid' ? s.message : '';
  }

  protected expiry(iso: string): string {
    return expiryDay(iso);
  }

  private async start(): Promise<void> {
    const token = this.doc.location.hash.replace(/^#/, '');
    if (!InvitationToken.safeParse(token).success) {
      this.state.set({ kind: 'invalid', message: this.t.noToken });
      return;
    }
    const user = await this.auth.ensureLoaded();
    if (!user) {
      this.state.set({ kind: 'login' });
      return;
    }
    this.doc.defaultView?.history.replaceState(null, '', this.doc.location.pathname);
    try {
      this.state.set({ kind: 'preview', token, preview: await this.api.preview(token) });
    } catch (err) {
      this.state.set({ kind: 'invalid', message: apiErrorMessage(err) });
    }
  }

  protected async accept(): Promise<void> {
    const s = this.state();
    if (s.kind !== 'preview') return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.accept(s.token);
      // Accepting switches the beta feature on; reload so the diary shows it.
      await this.profiles.load(true).catch(() => undefined);
      this.state.set({ kind: 'joined' });
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected decline(): void {
    this.state.set({ kind: 'declined' });
  }
}
