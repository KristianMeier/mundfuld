import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  type HistoryResponse,
  addIsoDays,
  hasBetaFeature,
  historyAverages,
  mondayOf,
} from '@mundfuld/shared';
import { HistoryService } from '../../core/api/account.service';
import { apiErrorMessage } from '../../core/api/diary.service';
import { ProfileService } from '../../core/api/profile.service';
import { isValidDateString, localDateString, parseLocalDate } from '../../shared/format/date';
import { DaNumberPipe, formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';
import { DietGuidelines } from './diet-guidelines';

const shortDate = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short' });

/**
 * Week view (SPEC.md F10): kcal per day as bars against the optional target, weekly averages.
 * No "shame" colours: a day over the target keeps the accent colour and gets a neutral text.
 * The bars are decorative; the same numbers are in the table below for screen readers.
 */
@Component({
  selector: 'app-history',
  imports: [RouterLink, DaNumberPipe, Icon, DietGuidelines],
  template: `
    <main class="page">
      <header class="flex items-center gap-2">
        <div class="min-w-0 flex-1">
          <h1 class="title">{{ t.title }}</h1>
          <p class="muted text-[15px] font-medium">
            <span data-testid="week-label">{{ weekLabel() }}</span>
            @if (!isThisWeek()) {
              ·
              <button type="button" class="link" (click)="goTo(thisMonday())">
                {{ t.thisWeek }}
              </button>
            }
          </p>
        </div>
        <button type="button" class="icon-btn" (click)="go(-7)" [attr.aria-label]="t.prevWeek">
          <app-icon name="chevronLeft" />
        </button>
        <button
          type="button"
          class="icon-btn"
          (click)="go(7)"
          [disabled]="isThisWeek()"
          [attr.aria-label]="t.nextWeek"
        >
          <app-icon name="chevronRight" />
        </button>
      </header>

      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }

      @if (data(); as h) {
        <section class="card" [attr.aria-label]="t.chartLabel">
          @if (h.targets.kcal !== null) {
            <p class="muted mb-2 text-sm" data-testid="target-label">
              {{ t.targetLine(fmt(h.targets.kcal)) }}
            </p>
          }
          <div class="relative h-44" aria-hidden="true">
            @if (h.targets.kcal !== null) {
              <div
                class="absolute inset-x-0 border-t-2 border-dashed border-[var(--color-ink-muted)]"
                [style.bottom.%]="heightPct(h.targets.kcal)"
                data-testid="target-line"
              ></div>
            }
            <div class="flex h-full items-end gap-2">
              @for (d of h.days; track d.date) {
                <div class="flex h-full flex-1 flex-col items-center justify-end">
                  @if (d.entryCount > 0) {
                    <div
                      class="w-full rounded-t-md bg-[var(--color-accent)]"
                      [style.height.%]="heightPct(d.totals.kcal)"
                      data-testid="bar"
                    ></div>
                  } @else {
                    <div
                      class="h-1 w-full rounded-full bg-[var(--color-line)]"
                      data-testid="bar-empty"
                    ></div>
                  }
                </div>
              }
            </div>
          </div>
          <div class="mt-1 flex gap-2 text-center text-xs" aria-hidden="true">
            @for (d of h.days; track d.date; let i = $index) {
              <div class="flex-1">
                <span class="block font-semibold">{{ t.daysShort[i] }}</span>
                <span class="muted block">{{
                  d.entryCount > 0 ? (d.totals.kcal | daNumber) : '–'
                }}</span>
              </div>
            }
          </div>
        </section>

        <section class="card" data-testid="averages">
          <h2 class="font-semibold">{{ t.averageTitle }}</h2>
          @if (averages(); as a) {
            <dl class="mt-2 grid grid-cols-2 gap-3">
              <div class="flex flex-col-reverse">
                <dt class="muted text-sm">{{ t.averageKcal }}</dt>
                <dd class="text-2xl font-bold" data-testid="avg-kcal">{{ a.kcal | daNumber }}</dd>
              </div>
              <div class="flex flex-col-reverse">
                <dt class="muted text-sm">{{ t.averageProtein }}</dt>
                <dd class="text-2xl font-bold" data-testid="avg-protein">
                  {{ a.protein | daNumber: 1 }}
                </dd>
              </div>
            </dl>
            <p class="muted mt-2 text-sm">{{ t.averageBasis(a.loggedDays) }}</p>
          } @else {
            <p class="mt-2 text-sm font-semibold">{{ t.emptyWeek }}</p>
            <p class="muted text-sm">{{ t.emptyWeekHint }}</p>
            <a class="link inline-flex min-h-11 items-center text-sm" routerLink="/">{{
              t.toDiary
            }}</a>
          }
        </section>

        @if (dietGuidelinesOn()) {
          <app-diet-guidelines [monday]="monday()" />
        }

        <section class="card p-0">
          <table class="w-full text-sm" data-testid="history-table">
            <caption class="px-5 pt-4 text-left font-semibold">
              {{
                t.tableCaption
              }}
            </caption>
            <thead>
              <tr class="muted text-left">
                <th scope="col" class="px-5 py-2 font-normal">{{ t.colDay }}</th>
                <th scope="col" class="px-2 py-2 text-right font-normal">{{ t.colKcal }}</th>
                <th scope="col" class="px-5 py-2 text-right font-normal">{{ t.colProtein }}</th>
              </tr>
            </thead>
            <tbody>
              @for (d of h.days; track d.date; let i = $index) {
                <tr class="border-t border-[var(--color-line)]">
                  <th scope="row" class="px-5 py-2 text-left font-semibold">
                    {{ t.days[i] }} <span class="muted font-normal">{{ dayDate(d.date) }}</span>
                  </th>
                  @if (d.entryCount > 0) {
                    <td class="px-2 py-2 text-right">
                      {{ d.totals.kcal | daNumber }}
                      @if (h.targets.kcal !== null && d.totals.kcal > h.targets.kcal) {
                        <span class="muted block text-xs">{{ t.overTarget }}</span>
                      }
                    </td>
                    <td class="px-5 py-2 text-right">{{ d.totals.protein | daNumber: 1 }}</td>
                  } @else {
                    <td class="muted py-2 pr-5 text-right" colspan="2">{{ t.notLogged }}</td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </section>
      } @else if (!error()) {
        <div
          class="flex flex-col gap-6"
          role="status"
          aria-busy="true"
          [attr.aria-label]="loadingLabel"
        >
          <div class="card h-56 animate-pulse"></div>
          <div class="card h-24 animate-pulse"></div>
          <div class="card h-64 animate-pulse"></div>
        </div>
      } @else {
        <button type="button" class="btn-secondary" (click)="load(monday(), sunday())">
          {{ retryLabel }}
        </button>
      }
    </main>
  `,
})
export class History {
  private readonly history = inject(HistoryService);
  private readonly router = inject(Router);
  private readonly profiles = inject(ProfileService);

  /** Query param ?uge=YYYY-MM-DD (any day in the week). Defaults to this week. */
  readonly uge = input<string | undefined>();

  protected readonly t = da.history;
  protected readonly thisMonday = signal(mondayOf(localDateString()));
  protected readonly monday = computed(() => {
    const u = this.uge();
    return isValidDateString(u) ? mondayOf(u) : this.thisMonday();
  });
  protected readonly sunday = computed(() => addIsoDays(this.monday(), 6));
  protected readonly isThisWeek = computed(() => this.monday() >= this.thisMonday());
  protected readonly data = signal<HistoryResponse | null>(null);
  protected readonly error = signal<string | null>(null);

  /** Beta "dietGuidelines" (TODO 8.4): "Ugen og kostrådene" under the averages. */
  protected readonly dietGuidelinesOn = computed(() =>
    hasBetaFeature(this.profiles.profile(), 'dietGuidelines'),
  );

  protected readonly averages = computed(() => {
    const d = this.data();
    return d ? historyAverages(d.days) : null;
  });

  protected readonly weekLabel = computed(() =>
    this.t.weekLabel(this.dayDate(this.monday()), this.dayDate(this.sunday())),
  );

  /** Top of the scale: the largest day or the target, plus headroom for the target line. */
  private readonly scaleMax = computed(() => {
    const d = this.data();
    if (!d) return 1;
    const top = Math.max(d.targets.kcal ?? 0, ...d.days.map((x) => x.totals.kcal));
    return top > 0 ? top * 1.1 : 1;
  });

  constructor() {
    // The beta switch lives in the profile; Historik works without it if this fails.
    void this.profiles.load().catch(() => undefined);
    effect(() => {
      void this.load(this.monday(), this.sunday());
    });
  }

  protected readonly loadingLabel = da.common.loading;
  protected readonly retryLabel = da.common.retry;

  protected async load(from: string, to: string): Promise<void> {
    this.error.set(null);
    this.data.set(null);
    try {
      const res = await this.history.range(from, to);
      if (from === this.monday()) this.data.set(res);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    }
  }

  protected heightPct(kcal: number): number {
    return Math.min(100, (kcal / this.scaleMax()) * 100);
  }

  protected fmt(n: number): string {
    return formatDa(n);
  }

  protected dayDate(date: string): string {
    return shortDate.format(parseLocalDate(date));
  }

  protected go(days: number): void {
    this.goTo(addIsoDays(this.monday(), days));
  }

  protected goTo(monday: string): void {
    void this.router.navigate([], {
      queryParams: { uge: monday === this.thisMonday() ? null : monday },
      queryParamsHandling: 'merge',
    });
  }
}
