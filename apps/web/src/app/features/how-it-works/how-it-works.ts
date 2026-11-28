import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { type IconName } from '@mundfuld/shared';
import { AuthService } from '../../core/auth/auth.service';
import { formatDa } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { BackButton } from '../../shared/ui/back-button';
import { Icon } from '../../shared/ui/icon';
import summaryJson from './eval-summary.json';
import { type EvalScore, type EvalSummary } from './eval-summary.types';

/** Generated from evals/results by `npm run evals:summary` – never edited by hand. */
const summary: EvalSummary = summaryJson;

const RESULTS_URL = 'https://github.com/KristianMeier/mundfuld/tree/main/evals/results';

/** "100 % (114/114)". */
export function scoreLabel(s: EvalScore | null): string {
  return s ? `${formatDa(s.pct)} % (${s.hits}/${s.total})` : '–';
}

/** "27. november 2026" from YYYY-MM-DD (no time-zone shift). */
export function dateLabel(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('da-DK', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const usd = new Intl.NumberFormat('da-DK', {
  style: 'currency',
  currency: 'USD',
  currencyDisplay: 'narrowSymbol',
  maximumFractionDigits: 4,
});

/**
 * Public page "Sådan virker AI'en" (TODO 8.11): the flow, the grounding rule (AI finds foods and
 * amounts; numbers come from FCDB/OFF), the latest eval results and the known limitations.
 * Every number comes from eval-summary.json. Texts in da.howItWorks.
 */
@Component({
  selector: 'app-how-it-works',
  imports: [NgTemplateOutlet, RouterLink, BackButton, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page lg:max-w-[720px]">
      <header class="flex flex-col gap-2">
        <div class="flex items-center gap-3">
          <app-back-button [link]="auth.isLoggedIn() ? '/' : '/login'" [label]="t.back" />
          <h1 class="title">{{ t.title }}</h1>
        </div>
        <p class="text-[17px]">{{ t.intro }}</p>
      </header>

      <section
        class="rounded-[28px] bg-[var(--color-plate)] p-6 text-[var(--color-plate-ink)]"
        aria-labelledby="hiw-principle"
      >
        <h2 id="hiw-principle" class="text-[22px] leading-7 font-extrabold tracking-[-0.01em]">
          {{ t.principle.title }}
        </h2>
        <div class="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <h3 class="font-bold text-[var(--color-plate-ring)]">{{ t.principle.doesTitle }}</h3>
            <ul class="mt-2 flex flex-col gap-2">
              @for (item of t.principle.does; track $index) {
                <li class="flex gap-2">
                  <app-icon
                    name="check"
                    [size]="18"
                    class="mt-0.5 text-[var(--color-plate-ring)]"
                  />
                  {{ item }}
                </li>
              }
            </ul>
          </div>
          <div>
            <h3 class="font-bold text-[var(--color-plate-ring)]">{{ t.principle.doesNotTitle }}</h3>
            <ul class="mt-2 flex flex-col gap-2">
              @for (item of t.principle.doesNot; track $index) {
                <li class="flex gap-2">
                  <app-icon
                    name="close"
                    [size]="18"
                    class="mt-0.5 text-[var(--color-plate-muted)]"
                  />
                  {{ item }}
                </li>
              }
            </ul>
          </div>
        </div>
        <p class="mt-5 border-t border-white/15 pt-4 text-sm text-[var(--color-plate-muted)]">
          {{ t.principle.source }}
        </p>
      </section>

      <section class="flex flex-col gap-3" aria-labelledby="hiw-flow">
        <h2 id="hiw-flow" class="heading">{{ t.flow.title }}</h2>
        <ol class="flex flex-col" data-testid="flow">
          @for (step of t.flow.steps; track step.id; let last = $last) {
            <li class="relative flex gap-4 pb-3" [attr.data-who]="step.who">
              @if (!last) {
                <span
                  class="absolute top-12 bottom-0 left-[21px] w-0.5 bg-[var(--color-line)]"
                  aria-hidden="true"
                ></span>
              }
              <span
                class="relative inline-flex size-11 shrink-0 items-center justify-center rounded-[14px]"
                [class]="wellClass(step.who)"
                aria-hidden="true"
              >
                <app-icon [name]="icon(step.icon)" [size]="22" />
              </span>
              <div class="card flex-1 p-4">
                <p class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span class="heading text-base">{{ step.title }}</span>
                  <span class="muted text-[13px] font-semibold">{{ who(step.who) }}</span>
                </p>
                <p class="muted mt-1 text-[15px]">{{ step.text }}</p>
              </div>
            </li>
          }
        </ol>
        <p class="notice flex items-start gap-2">
          <app-icon name="barcode" [size]="18" class="mt-0.5" />{{ t.flow.barcode }}
        </p>
      </section>

      <section class="flex flex-col gap-3" aria-labelledby="hiw-evals">
        <h2 id="hiw-evals" class="heading">{{ t.evals.title }}</h2>
        <p>{{ t.evals.intro }}</p>

        <div class="card overflow-x-auto p-0">
          <table class="num w-full text-left text-[15px]" data-testid="text-evals">
            <caption class="px-4 pt-4 text-left">
              <span class="heading block text-base">{{ t.evals.textTitle(s.text.cases) }}</span>
              <span class="muted text-sm">{{ t.evals.meta(date(s.text.date), s.text.model) }}</span>
            </caption>
            <thead class="sr-only">
              <tr>
                <th scope="col">{{ t.evals.metric }}</th>
                <th scope="col">{{ t.evals.result }}</th>
              </tr>
            </thead>
            <tbody>
              @for (row of textRows; track row.label) {
                <tr class="border-t border-[var(--color-line)] first:border-t-0">
                  <th scope="row" class="px-4 py-3 font-medium">{{ row.label }}</th>
                  <td class="px-4 py-3 text-right font-semibold whitespace-nowrap">
                    {{ row.value }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <div class="card overflow-x-auto p-0">
          <table class="num w-full text-left text-[15px]" data-testid="photo-evals">
            <caption class="px-4 pt-4 pb-2 text-left">
              <span class="heading block text-base">{{ t.evals.photoTitle(s.photo.cases) }}</span>
              <span class="muted text-sm">{{
                t.evals.meta(date(s.photo.date), s.photo.model)
              }}</span>
            </caption>
            <thead>
              <tr class="muted text-[13px]">
                <th scope="col" class="px-4 py-2 font-semibold">{{ t.evals.columns.mode }}</th>
                <th scope="col" class="px-2 py-2 text-right font-semibold">
                  {{ t.evals.columns.cases }}
                </th>
                <th scope="col" class="px-2 py-2 text-right font-semibold">
                  {{ t.evals.columns.recall }}
                </th>
                <th scope="col" class="px-2 py-2 text-right font-semibold">
                  {{ t.evals.columns.precision }}
                </th>
                <th scope="col" class="px-2 py-2 text-right font-semibold">
                  {{ t.evals.columns.grams }}
                </th>
                <th scope="col" class="px-4 py-2 text-right font-semibold">
                  {{ t.evals.columns.fcdbMatch }}
                </th>
              </tr>
            </thead>
            <tbody>
              @for (m of s.photo.modes; track m.mode) {
                <tr class="border-t border-[var(--color-line)]">
                  <th scope="row" class="px-4 py-3 font-medium">
                    {{ t.evals.modes[m.mode] ?? m.mode }}
                  </th>
                  <td class="px-2 py-3 text-right">{{ m.cases }}</td>
                  <td class="px-2 py-3 text-right font-semibold">{{ pct(m.recall) }}</td>
                  <td class="px-2 py-3 text-right font-semibold">{{ pct(m.precision) }}</td>
                  <td class="px-2 py-3 text-right font-semibold">{{ pct(m.grams) }}</td>
                  <td class="px-4 py-3 text-right font-semibold">{{ pct(m.fcdbMatch) }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="muted border-t border-[var(--color-line)] px-4 py-3 text-sm">
            {{ t.evals.photoNote }}
          </p>
        </div>

        <a class="link inline-flex min-h-11 items-center gap-2 self-start" [href]="resultsUrl">
          {{ t.evals.allResults }}<app-icon name="externalLink" [size]="16" />
        </a>
      </section>

      <section class="flex flex-col gap-3" aria-labelledby="hiw-examples">
        <h2 id="hiw-examples" class="heading">{{ t.examples.title }}</h2>
        <p>{{ t.examples.intro }}</p>
        <ul class="flex flex-col gap-3" data-testid="examples">
          @for (c of s.examples; track c.id) {
            <li class="card flex flex-col gap-3 p-4">
              <ng-container *ngTemplateOutlet="caseBody; context: { $implicit: c }"></ng-container>
            </li>
          }
        </ul>

        @if (s.misses.length) {
          <h3 class="heading mt-2 text-base">{{ t.examples.missesTitle }}</h3>
          <p class="muted -mt-1 text-[15px]">{{ t.examples.missesIntro }}</p>
          <ul class="flex flex-col gap-3" data-testid="misses">
            @for (c of s.misses; track c.id) {
              <li class="card flex flex-col gap-3 p-4">
                <ng-container
                  *ngTemplateOutlet="caseBody; context: { $implicit: c }"
                ></ng-container>
              </li>
            }
          </ul>
        }
      </section>

      <section class="card flex flex-col gap-3" aria-labelledby="hiw-limits">
        <h2 id="hiw-limits" class="heading">{{ t.limits.title }}</h2>
        <ul class="flex list-disc flex-col gap-2 pl-5" data-testid="limits">
          @for (item of limits; track $index) {
            <li>{{ item }}</li>
          }
        </ul>
      </section>

      <nav class="flex flex-col gap-1" [attr.aria-label]="t.title">
        <a class="link inline-flex min-h-11 items-center gap-2" routerLink="/privatliv">
          <app-icon name="shield" [size]="18" />{{ t.links.privacy }}
        </a>
        @if (!auth.isLoggedIn()) {
          <a class="link inline-flex min-h-11 items-center gap-2" routerLink="/login">
            <app-icon name="flash" [size]="18" />{{ t.links.demo }}
          </a>
        }
      </nav>
    </main>

    <ng-template #caseBody let-c>
      <p class="flex flex-wrap items-baseline justify-between gap-x-3">
        <q class="font-semibold">{{ c.input }}</q>
        <span class="muted text-[13px] font-semibold">{{
          t.examples.modes[c.mode] ?? c.mode
        }}</span>
      </p>
      <div>
        <p class="muted text-[13px] font-semibold">{{ t.examples.found }}</p>
        @if (c.items.length) {
          <ul class="mt-1 flex flex-col gap-1 text-[15px]">
            @for (item of c.items; track $index) {
              <li class="flex items-baseline justify-between gap-3">
                <span>
                  {{ item.match ?? item.name }}
                  @if (!item.match) {
                    <span class="muted">({{ t.examples.noMatch }})</span>
                  }
                  @if (item.flagged) {
                    <span
                      class="ml-1 inline-flex items-center gap-1 rounded-full bg-[var(--color-surface-sunken)] px-2 text-[13px] font-semibold"
                    >
                      <app-icon name="alert" [size]="14" />{{ t.examples.flagged }}
                    </span>
                  }
                </span>
                <span class="num muted shrink-0">{{ grams(item.grams) }}</span>
              </li>
            }
          </ul>
        } @else {
          <p class="mt-1 text-[15px]">{{ t.examples.empty }}</p>
        }
      </div>
      @if (t.examples.notes[c.kind]; as note) {
        <p class="muted text-[15px]">{{ note }}</p>
      }
    </ng-template>
  `,
})
export class HowItWorks {
  protected readonly auth = inject(AuthService);
  protected readonly t = da.howItWorks;
  protected readonly s = summary;
  protected readonly resultsUrl = RESULTS_URL;

  protected readonly textRows = textRows(summary);
  protected readonly limits = [
    ...da.howItWorks.limits.items,
    ...(summary.photo.flagged
      ? [da.howItWorks.limits.photoFlagged(`${formatDa(summary.photo.flagged.pct)} %`)]
      : []),
    da.howItWorks.limits.photoSmall(summary.photo.cases),
  ];

  constructor() {
    void this.auth.ensureLoaded();
  }

  protected date = dateLabel;
  protected pct(s: EvalScore | null): string {
    return s ? `${formatDa(s.pct)} %` : '–';
  }
  protected grams(g: number): string {
    return da.howItWorks.examples.grams(formatDa(g));
  }
  protected icon(name: string): IconName {
    return name as IconName;
  }
  protected who(key: string): string {
    return (da.howItWorks.flow.who as Record<string, string>)[key] ?? key;
  }
  protected wellClass(key: string): string {
    return key === 'ai'
      ? 'bg-[var(--color-plate)] text-[var(--color-plate-ring)]'
      : key === 'you'
        ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
        : 'bg-[var(--color-surface-sunken)] text-[var(--color-ink)]';
  }
}

/** The text-run table: label → formatted value, skipping metrics the run did not report. */
export function textRows(s: EvalSummary): { label: string; value: string }[] {
  const m = da.howItWorks.evals.metrics;
  const run = s.text;
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, score: EvalScore | null) => {
    if (score) rows.push({ label, value: scoreLabel(score) });
  };
  add(m.recall, run.recall);
  add(m.precision, run.precision);
  add(m.grams, run.grams);
  add(m.fcdbMatch, run.fcdbMatch);
  add(m.nonFood, run.nonFood);
  add(m.flagged, run.flagged);
  rows.push({ label: m.errors, value: formatDa(run.errors) });
  if (run.latency) {
    rows.push({
      label: m.latency,
      value: da.howItWorks.evals.latency(
        formatDa(run.latency.medianMs / 1000, 1),
        formatDa(run.latency.maxMs / 1000, 1),
      ),
    });
  }
  if (run.cost) {
    rows.push({
      label: m.cost,
      value: da.howItWorks.evals.cost(
        usd.format(run.cost.perCaseUsd),
        usd.format(run.cost.totalUsd),
        run.cases,
      ),
    });
  }
  return rows;
}
