import { DOCUMENT } from '@angular/common';
import { Component, type ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DELETE_ACCOUNT_CONFIRMATION, type DataSourcesResponse } from '@mundfuld/shared';
import { AccountService, downloadBlob } from '../../core/api/account.service';
import { apiErrorMessage } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { localDateString } from '../../shared/format/date';
import { formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { ThemeSwitcher } from '../../shared/ui/theme-switcher';
import { ReviewDraftService } from '../log/review-draft';

/**
 * Settings and data (SPEC.md F11): targets, "Send automatisk", theme, export, account
 * deletion, sources and licences, disclaimer. Also holds "Log ud" (moved from the diary).
 */
@Component({
  selector: 'app-settings',
  imports: [RouterLink, ThemeSwitcher],
  styles: `
    dialog::backdrop {
      background: rgb(0 0 0 / 0.4);
    }
  `,
  template: `
    <main class="page">
      <header>
        <a class="link inline-flex min-h-11 items-center text-sm" routerLink="/">{{ t.back }}</a>
        <h1 class="mt-2 text-2xl font-bold tracking-tight">{{ t.title }}</h1>
      </header>

      <p class="sr-only" aria-live="polite">{{ status() }}</p>
      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }

      <section class="card flex flex-col gap-2" aria-labelledby="goals-h">
        <h2 id="goals-h" class="font-semibold">{{ t.goalsTitle }}</h2>
        <p class="muted text-sm" data-testid="goals-summary">{{ goalsSummary() }}</p>
        <a class="link inline-flex min-h-11 items-center" routerLink="/goals">{{ t.goalsEdit }}</a>
      </section>

      <section class="card flex flex-col gap-2" aria-labelledby="voice-h">
        <h2 id="voice-h" class="font-semibold">{{ t.voiceTitle }}</h2>
        <label class="flex min-h-11 cursor-pointer items-center justify-between gap-4">
          <span class="font-semibold">{{ t.autoSend }}</span>
          <input
            type="checkbox"
            role="switch"
            class="size-6 shrink-0 accent-[var(--color-accent)]"
            [checked]="autoSend()"
            [disabled]="savingAutoSend()"
            (change)="toggleAutoSend($event)"
            aria-describedby="auto-send-hint"
            data-testid="auto-send"
          />
        </label>
        <p id="auto-send-hint" class="muted text-sm">{{ t.autoSendHint }}</p>
      </section>

      <section class="card flex items-center justify-between gap-4" aria-labelledby="theme-h">
        <h2 id="theme-h" class="font-semibold">{{ t.themeTitle }}</h2>
        <app-theme-switcher />
      </section>

      <section class="card flex flex-col gap-4" aria-labelledby="data-h">
        <h2 id="data-h" class="font-semibold">{{ t.dataTitle }}</h2>
        <div>
          <button
            type="button"
            class="btn-secondary w-full"
            [disabled]="exporting()"
            (click)="exportData()"
            data-testid="export"
          >
            {{ exporting() ? t.exporting : t.export }}
          </button>
          <p class="muted mt-1 text-sm">{{ t.exportHint }}</p>
        </div>
        <div>
          <button
            type="button"
            class="btn-secondary w-full"
            (click)="openDelete()"
            data-testid="delete-open"
          >
            {{ t.deleteAccount }}
          </button>
          <p class="muted mt-1 text-sm">{{ t.deleteHint }}</p>
        </div>
        <button type="button" class="btn-secondary w-full" (click)="logout()">
          {{ t.logout }}
        </button>
      </section>

      <section class="card flex flex-col gap-3 text-sm" aria-labelledby="sources-h">
        <h2 id="sources-h" class="text-base font-semibold">{{ t.sourcesTitle }}</h2>
        <p lang="en" data-testid="fcdb-attribution">
          {{ t.fcdbCitation }}
          <a class="link break-all" [href]="t.fcdbDoi" target="_blank" rel="noopener">{{
            t.fcdbDoi
          }}</a>
          – {{ t.licensedUnder }}
          <a class="link" [href]="t.fcdbLicenseUrl" target="_blank" rel="noopener">{{
            t.fcdbLicense
          }}</a>.
        </p>
        <p data-testid="off-attribution">
          <a class="link" [href]="t.offUrl" target="_blank" rel="noopener">{{ t.offText }}</a>
          (<a class="link" [href]="t.offLicenseUrl" target="_blank" rel="noopener">{{
            t.offLicense
          }}</a
          >)
        </p>
        @for (s of sources(); track s.name) {
          <p class="muted" data-testid="dataset-version">
            {{ t.datasetVersion(sourceName(s.name), s.version) }}
          </p>
        }
      </section>

      <footer class="flex flex-col gap-2 pb-4 text-sm">
        <p class="muted">{{ t.disclaimer }}</p>
        <a class="link inline-flex min-h-11 items-center" routerLink="/privatliv">{{
          t.privacy
        }}</a>
      </footer>
    </main>

    <dialog
      #deleteDialog
      class="m-auto w-[min(440px,calc(100vw-2rem))] rounded-2xl bg-[var(--color-surface-raised)] p-0 text-[var(--color-ink)]"
      aria-labelledby="delete-title"
      aria-describedby="delete-text"
      (close)="confirmText.set('')"
    >
      <form class="flex flex-col gap-4 p-5" (submit)="$event.preventDefault(); deleteAccount()">
        <h2 id="delete-title" class="text-lg font-semibold">{{ t.deleteDialogTitle }}</h2>
        <p id="delete-text" class="text-sm">{{ t.deleteDialogText }}</p>
        @if (deleteError()) {
          <p class="alert" role="alert">{{ deleteError() }}</p>
        }
        <div>
          <label class="label" for="delete-confirm">{{ t.deleteTypeLabel }}</label>
          <input
            id="delete-confirm"
            class="input"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            [value]="confirmText()"
            (input)="confirmText.set($any($event.target).value)"
            data-testid="delete-input"
          />
        </div>
        <div class="flex gap-3">
          <button type="button" class="btn-secondary ml-auto" (click)="closeDelete()">
            {{ t.deleteCancel }}
          </button>
          <button
            type="submit"
            class="btn-primary w-auto px-6"
            [disabled]="!canDelete() || deleting()"
            data-testid="delete-confirm"
          >
            {{ deleting() ? t.deleting : t.deleteConfirm }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class Settings {
  private readonly account = inject(AccountService);
  private readonly profiles = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly reviewDrafts = inject(ReviewDraftService);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);

  protected readonly t = da.settings;
  protected readonly error = signal<string | null>(null);
  protected readonly status = signal('');
  protected readonly sources = signal<DataSourcesResponse['sources']>([]);

  protected readonly savingAutoSend = signal(false);
  protected readonly autoSend = computed(
    () => this.profiles.profile()?.autoSendTranscript ?? false,
  );

  protected readonly exporting = signal(false);

  protected readonly confirmText = signal('');
  protected readonly canDelete = computed(
    () => this.confirmText().trim() === DELETE_ACCOUNT_CONFIRMATION,
  );
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);
  private readonly deleteDialog = viewChild.required<ElementRef<HTMLDialogElement>>('deleteDialog');

  protected readonly goalsSummary = computed(() => {
    const p = this.profiles.profile();
    const parts = [
      p?.kcalTarget != null ? this.t.goalsKcal(formatDa(p.kcalTarget)) : null,
      p?.proteinGTarget != null ? this.t.goalsProtein(formatDa(p.proteinGTarget)) : null,
    ].filter((x): x is string => x !== null);
    return parts.length ? parts.join(' · ') : this.t.goalsNone;
  });

  constructor() {
    void this.profiles.load().catch((err: unknown) => this.error.set(apiErrorMessage(err)));
    // Sources are a nice-to-have: the licence texts are shown even if this fails.
    void this.account
      .sources()
      .then((s) => this.sources.set(s))
      .catch(() => undefined);
  }

  protected sourceName(name: string): string {
    return name === 'fcdb' ? 'FCDB' : name === 'off' ? 'Open Food Facts' : name;
  }

  protected async toggleAutoSend(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const value = input.checked;
    this.savingAutoSend.set(true);
    this.error.set(null);
    try {
      await this.profiles.patch({ autoSendTranscript: value });
      this.status.set(da.goals.saved);
    } catch (err) {
      input.checked = !value;
      this.error.set(apiErrorMessage(err));
    } finally {
      this.savingAutoSend.set(false);
    }
  }

  protected async exportData(): Promise<void> {
    this.exporting.set(true);
    this.error.set(null);
    try {
      const { blob, fileName } = await this.account.exportData(localDateString());
      downloadBlob(this.doc, blob, fileName);
      this.status.set(this.t.exported);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.exporting.set(false);
    }
  }

  protected openDelete(): void {
    this.deleteError.set(null);
    this.confirmText.set('');
    this.deleteDialog().nativeElement.showModal();
  }

  protected closeDelete(): void {
    this.deleteDialog().nativeElement.close();
  }

  protected async deleteAccount(): Promise<void> {
    if (!this.canDelete() || this.deleting()) return;
    this.deleting.set(true);
    this.deleteError.set(null);
    try {
      await this.account.deleteAccount();
    } catch (err) {
      this.deleteError.set(apiErrorMessage(err));
      this.deleting.set(false);
      return;
    }
    // The server has deleted the account and expired the cookie; forget everything in memory.
    // The theme is a device preference (localStorage) and stays.
    this.auth.forgetSession();
    this.profiles.clear();
    this.reviewDrafts.clear();
    this.closeDelete();
    await this.router.navigate(['/login'], { queryParams: { slettet: 1 } });
  }

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    this.profiles.clear();
    // An unsaved review holds the user's food text; never show it to the next user.
    this.reviewDrafts.clear();
    await this.router.navigateByUrl('/login');
  }
}
