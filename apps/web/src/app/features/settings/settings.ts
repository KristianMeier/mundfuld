import { DOCUMENT } from '@angular/common';
import { Component, type ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  BETA_FEATURES,
  type BetaFeature,
  DELETE_ACCOUNT_CONFIRMATION,
  type DataSourcesResponse,
  type IconName,
  hasBetaFeature,
  withBetaFeature,
} from '@mundfuld/shared';
import { AccountService, downloadBlob } from '../../core/api/account.service';
import { apiErrorMessage } from '../../core/api/diary.service';
import { PlaceService } from '../../core/api/places.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { localDateString } from '../../shared/format/date';
import { formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { ThemeSwitcher } from '../../shared/ui/theme-switcher';
import { Icon } from '../../shared/ui/icon';
import { ReviewDraftService } from '../log/review-draft';
import { OfflineQueueService } from '../../core/offline/offline-queue.service';
import { HouseholdSettings } from '../household/household-settings';

/**
 * Settings and data (SPEC.md F11): targets, "Send automatisk", theme, export, account
 * deletion, sources and licences, disclaimer. Also holds "Log ud" (moved from the diary).
 */
@Component({
  selector: 'app-settings',
  imports: [RouterLink, ThemeSwitcher, Icon, HouseholdSettings],
  styles: `
    dialog::backdrop {
      background: rgb(0 0 0 / 0.4);
    }
  `,
  template: `
    <main class="page">
      <header>
        <h1 class="title">{{ t.title }}</h1>
      </header>

      <p class="sr-only" aria-live="polite">{{ status() }}</p>
      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }

      <section aria-labelledby="goals-h">
        <h2 id="goals-h" class="muted mb-2 px-1 text-sm font-semibold">{{ t.goalsTitle }}</h2>
        <div class="group">
          <a
            class="group-row"
            routerLink="/goals"
            aria-labelledby="goals-edit-name"
            aria-describedby="goals-summary"
            data-testid="goals-link"
          >
            <span class="icon-well"><app-icon name="target" [size]="18" /></span>
            <span class="min-w-0 flex-1">
              <span id="goals-edit-name" class="block font-semibold">{{ t.goalsEdit }}</span>
              <span
                id="goals-summary"
                class="muted num block text-sm"
                data-testid="goals-summary"
                >{{ goalsSummary() }}</span
              >
            </span>
            <app-icon name="chevronRight" [size]="18" class="muted" />
          </a>
        </div>
      </section>

      <section aria-labelledby="voice-h">
        <h2 id="voice-h" class="muted mb-2 px-1 text-sm font-semibold">{{ t.voiceTitle }}</h2>
        <div class="group">
          <label class="group-row cursor-pointer" for="auto-send">
            <span class="icon-well"><app-icon name="mic" [size]="18" /></span>
            <span id="auto-send-name" class="flex-1 font-semibold">{{ t.autoSend }}</span>
            <!-- Explicit name + aria-checked: some screen readers announced only the value "on". -->
            <input
              id="auto-send"
              type="checkbox"
              role="switch"
              class="switch"
              aria-labelledby="auto-send-name"
              [attr.aria-checked]="autoSend()"
              [checked]="autoSend()"
              [disabled]="savingAutoSend()"
              (change)="toggleAutoSend($event)"
              aria-describedby="auto-send-hint"
              data-testid="auto-send"
            />
          </label>
        </div>
        <p id="auto-send-hint" class="muted mt-2 px-1 text-sm">{{ t.autoSendHint }}</p>
      </section>

      <section aria-labelledby="beta-h" data-testid="beta-section">
        <h2 id="beta-h" class="muted mb-2 px-1 text-sm font-semibold">{{ beta.title }}</h2>
        <div class="group">
          @for (f of betaFeatures; track f) {
            <label class="group-row cursor-pointer" [for]="'beta-' + f">
              <span class="icon-well"><app-icon [name]="betaIcons[f]" [size]="18" /></span>
              <span class="min-w-0 flex-1">
                <span class="block font-semibold" [id]="'beta-' + f + '-name'">{{
                  beta.features[f].title
                }}</span>
                <span class="muted block text-sm" [id]="'beta-' + f + '-desc'">{{
                  beta.features[f].description
                }}</span>
              </span>
              <input
                [id]="'beta-' + f"
                type="checkbox"
                role="switch"
                class="switch"
                [attr.aria-labelledby]="'beta-' + f + '-name'"
                [attr.aria-checked]="betaOn(f)"
                [checked]="betaOn(f)"
                [disabled]="savingBeta()"
                (change)="toggleBeta(f, $event)"
                [attr.aria-describedby]="'beta-' + f + '-desc'"
                [attr.data-testid]="'beta-' + f"
              />
            </label>
          }
        </div>
        <p class="muted mt-2 px-1 text-sm">{{ beta.hint }}</p>
      </section>

      @if (betaOn('household')) {
        <app-household-settings />
      }

      <section aria-labelledby="theme-h">
        <h2 id="theme-h" class="sr-only">{{ t.themeTitle }}</h2>
        <div class="group">
          <div class="group-row">
            <span class="icon-well"><app-icon name="moon" [size]="18" /></span>
            <span class="flex-1 font-semibold" aria-hidden="true">{{ t.themeTitle }}</span>
            <app-theme-switcher />
          </div>
        </div>
      </section>

      <section aria-labelledby="data-h">
        <h2 id="data-h" class="muted mb-2 px-1 text-sm font-semibold">{{ t.dataTitle }}</h2>
        <div class="group">
          <button
            type="button"
            class="group-row"
            [disabled]="exporting()"
            (click)="exportData()"
            aria-labelledby="export-name"
            aria-describedby="export-hint"
            data-testid="export"
          >
            <span class="icon-well"><app-icon name="download" [size]="18" /></span>
            <span class="min-w-0 flex-1">
              <span id="export-name" class="block font-semibold">{{
                exporting() ? t.exporting : t.export
              }}</span>
              <span id="export-hint" class="muted block text-sm">{{ t.exportHint }}</span>
            </span>
          </button>
          <button
            type="button"
            class="group-row"
            (click)="logout()"
            aria-labelledby="logout-name"
            data-testid="logout"
          >
            <span class="icon-well"><app-icon name="logOut" [size]="18" /></span>
            <span id="logout-name" class="flex-1 font-semibold">{{ t.logout }}</span>
          </button>
          <button
            type="button"
            class="group-row text-[var(--color-danger)]"
            (click)="openDelete()"
            aria-labelledby="delete-name"
            aria-describedby="delete-hint"
            data-testid="delete-open"
          >
            <span
              class="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-danger)]/10"
              ><app-icon name="trash" [size]="18"
            /></span>
            <span class="min-w-0 flex-1">
              <span id="delete-name" class="block font-semibold">{{ t.deleteAccount }}</span>
              <span id="delete-hint" class="muted block text-sm">{{ t.deleteHint }}</span>
            </span>
          </button>
        </div>
      </section>

      <section aria-labelledby="about-h">
        <h2 id="about-h" class="muted mb-2 px-1 text-sm font-semibold">{{ t.aboutTitle }}</h2>
        <div class="group">
          <a
            class="group-row"
            routerLink="/privatliv"
            aria-labelledby="privacy-name"
            data-testid="privacy-link"
          >
            <span class="icon-well"><app-icon name="shield" [size]="18" /></span>
            <span id="privacy-name" class="flex-1 font-semibold">{{ t.privacy }}</span>
            <app-icon name="chevronRight" [size]="18" class="muted" />
          </a>
          <div class="group-row items-start text-sm">
            <span class="icon-well"><app-icon name="info" [size]="18" /></span>
            <p class="muted flex-1 pt-1.5">{{ t.disclaimer }}</p>
          </div>
        </div>
      </section>

      <section
        class="flex flex-col gap-2 px-1 text-[13px] leading-[19px]"
        aria-labelledby="sources-h"
      >
        <h2 id="sources-h" class="muted text-sm font-semibold">{{ t.sourcesTitle }}</h2>
        <p lang="en" class="muted" data-testid="fcdb-attribution">
          {{ t.fcdbCitation }}
          <a class="link break-all" [href]="t.fcdbDoi" target="_blank" rel="noopener">{{
            t.fcdbDoi
          }}</a>
          – {{ t.licensedUnder }}
          <a class="link" [href]="t.fcdbLicenseUrl" target="_blank" rel="noopener">{{
            t.fcdbLicense
          }}</a>.
        </p>
        <p class="muted" data-testid="off-attribution">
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
    </main>

    <dialog
      #deleteDialog
      class="m-auto w-[min(460px,calc(100vw-2rem))] rounded-[24px] max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] border border-[var(--color-line)] bg-[var(--color-surface-raised)] p-0 text-[var(--color-ink)]"
      aria-labelledby="delete-title"
      aria-describedby="delete-text"
      (close)="confirmText.set('')"
    >
      <form class="flex flex-col gap-4 p-6" (submit)="$event.preventDefault(); deleteAccount()">
        <h2 id="delete-title" class="heading">{{ t.deleteDialogTitle }}</h2>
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
            class="btn-primary w-auto bg-[var(--color-danger)] px-6 text-white"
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
  private readonly offlineQueue = inject(OfflineQueueService);
  private readonly placeService = inject(PlaceService);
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

  protected readonly beta = da.beta;
  protected readonly betaFeatures = BETA_FEATURES;
  protected readonly betaIcons: Record<BetaFeature, IconName> = {
    garmin: 'activity',
    sources: 'info',
    refine: 'mic',
    multiMeal: 'clock',
    whatsMissing: 'target',
    recipes: 'utensils',
    dietGuidelines: 'history',
    offline: 'wifiOff',
    canteen: 'utensils',
    household: 'users',
  };
  protected readonly savingBeta = signal(false);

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
    setChecked(input, value);
    this.savingAutoSend.set(true);
    this.error.set(null);
    try {
      await this.profiles.patch({ autoSendTranscript: value });
      this.status.set(da.goals.saved);
    } catch (err) {
      setChecked(input, !value);
      this.error.set(apiErrorMessage(err));
    } finally {
      this.savingAutoSend.set(false);
    }
  }

  protected betaOn(feature: BetaFeature): boolean {
    return hasBetaFeature(this.profiles.profile(), feature);
  }

  /** One switch per beta feature; the server stores the whole list (PATCH { betaFeatures }). */
  protected async toggleBeta(feature: BetaFeature, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const value = input.checked;
    setChecked(input, value);
    this.savingBeta.set(true);
    this.error.set(null);
    try {
      const current = this.profiles.profile()?.betaFeatures ?? [];
      await this.profiles.patch({ betaFeatures: withBetaFeature(current, feature, value) });
      this.status.set(da.beta.saved);
    } catch (err) {
      setChecked(input, !value);
      this.error.set(apiErrorMessage(err));
    } finally {
      this.savingBeta.set(false);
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
    void this.offlineQueue.clear().catch(() => undefined);
    this.placeService.clear();
    this.closeDelete();
    await this.router.navigate(['/login'], { queryParams: { slettet: 1 } });
  }

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    this.profiles.clear();
    // An unsaved review holds the user's food text; never show it to the next user.
    this.reviewDrafts.clear();
    // Beta "offline": queued logs are health data on the device; they go with the session.
    void this.offlineQueue.clear().catch(() => undefined);
    this.placeService.clear();
    await this.router.navigateByUrl('/login');
  }
}

/** Keeps a switch's checked state and aria-checked in step while the change is saved. */
function setChecked(input: HTMLInputElement, checked: boolean): void {
  input.checked = checked;
  input.setAttribute('aria-checked', String(checked));
}
