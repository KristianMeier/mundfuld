import {
  Component,
  type ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  type BarcodeProduct,
  MEAL_ORDER,
  type Meal,
  Meal as MealSchema,
  type Per100g,
  hasBetaFeature,
  mealForTime,
  normalizeBarcode,
} from '@mundfuld/shared';
import { BarcodeService } from '../../core/api/barcode.service';
import { DiaryService, apiErrorCode, apiErrorMessage } from '../../core/api/diary.service';
import { isValidDateString, localDateString } from '../../shared/format/date';
import { DaNumberPipe, NutrientGramsPipe } from '../../shared/format/number';
import { da } from '../../shared/i18n/da';
import { type Amount, AmountPicker } from '../../shared/ui/amount-picker';
import { BarcodeScanner, type CameraProblem } from './scanner';
import { BackButton } from '../../shared/ui/back-button';
import { Icon } from '../../shared/ui/icon';
import { SourceInfo } from '../../shared/ui/source-info';
import { ProfileService } from '../../core/api/profile.service';

const PROBLEM_TEXT: Record<Exclude<CameraProblem, 'denied'>, string> = {
  unsupported: da.barcode.unsupported,
  noCamera: da.barcode.noCamera,
  busy: da.barcode.cameraBusy,
  failed: da.barcode.cameraFailed,
};

type View = 'scan' | 'loading' | 'result' | 'notFound';

const NUTRIENTS: { key: keyof Per100g; unit: string }[] = [
  { key: 'kcal', unit: 'kcal' },
  { key: 'protein', unit: 'g' },
  { key: 'carbs', unit: 'g' },
  { key: 'sugar', unit: 'g' },
  { key: 'fat', unit: 'g' },
  { key: 'fiber', unit: 'g' },
  { key: 'salt', unit: 'g' },
];

/**
 * Barcode scanning (SPEC.md F7): camera (BarcodeDetector, else lazy @zxing/browser) or the
 * number typed in → our API (cache, then Open Food Facts) → product card → amount → save.
 */
@Component({
  selector: 'app-barcode',
  imports: [
    FormsModule,
    RouterLink,
    DaNumberPipe,
    NutrientGramsPipe,
    AmountPicker,
    BackButton,
    Icon,
    SourceInfo,
  ],
  providers: [BarcodeScanner],
  template: `
    <main class="page">
      <header class="flex items-center gap-3">
        @if (view() === 'scan') {
          <app-back-button link="/" [queryParams]="backParams()" [label]="t.barcode.back" />
        } @else {
          <button
            type="button"
            class="icon-btn"
            (click)="scanAgain()"
            [attr.aria-label]="t.barcode.back.replace('← ', '')"
          >
            <app-icon name="chevronLeft" />
          </button>
        }
        <h1 class="title">{{ t.barcode.title }}</h1>
      </header>

      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }

      @switch (view()) {
        @case ('scan') {
          <section class="card flex flex-col gap-4" aria-labelledby="scan-title">
            <h2 id="scan-title" class="sr-only">{{ t.barcode.title }}</h2>
            <p>{{ t.barcode.intro }}</p>
            <p class="muted text-sm">{{ t.barcode.cameraExplain }}</p>
            <video
              #video
              class="aspect-[4/3] w-full rounded-xl bg-black object-cover"
              [class.hidden]="scanner.state() !== 'scanning'"
              [attr.aria-label]="t.barcode.videoLabel"
              playsinline
              muted
            ></video>
            <p class="muted text-sm" aria-live="polite" data-testid="scan-status">
              @if (scanner.state() === 'requesting') {
                {{ t.barcode.askingCamera }}
              } @else if (scanner.state() === 'scanning') {
                {{ t.barcode.scanning }}
              }
            </p>
            <button type="button" class="btn-primary" (click)="toggleCamera()">
              <app-icon [name]="scanner.state() === 'idle' ? 'camera' : 'stop'" />{{
                scanner.state() === 'idle' ? t.barcode.start : t.barcode.stop
              }}
            </button>
            @if (scanner.problem(); as p) {
              <div class="alert flex flex-col gap-2" role="alert" data-testid="camera-problem">
                @if (p === 'denied') {
                  <p class="font-semibold">{{ t.barcode.deniedTitle }}</p>
                  <p>{{ t.barcode.denied }}</p>
                  <ul class="flex list-disc flex-col gap-2 pl-5">
                    <li>{{ t.barcode.deniedChrome }}</li>
                    <li>{{ t.barcode.deniedSafari }}</li>
                  </ul>
                  <p>{{ t.barcode.deniedManual }}</p>
                } @else {
                  <p>{{ problemText(p) }}</p>
                }
              </div>
            }
          </section>

          <form class="card flex flex-col gap-3" (ngSubmit)="submitManual()" novalidate>
            <label class="label" for="ean">{{ t.barcode.manualLabel }}</label>
            <input
              id="ean"
              name="ean"
              class="input"
              inputmode="numeric"
              autocomplete="off"
              maxlength="20"
              [placeholder]="t.barcode.manualPlaceholder"
              [(ngModel)]="manual"
              [attr.aria-invalid]="manualInvalid()"
              [attr.aria-describedby]="manualInvalid() ? 'ean-error' : null"
            />
            @if (manualInvalid()) {
              <p id="ean-error" class="field-error">{{ t.barcode.invalid }}</p>
            }
            <button type="submit" class="btn-secondary">
              <app-icon name="search" />{{ t.barcode.manualSubmit }}
            </button>
          </form>
        }
        @case ('loading') {
          <div class="card h-48 animate-pulse" aria-busy="true"></div>
          <p class="muted" aria-live="polite">{{ t.barcode.lookingUp }}</p>
        }
        @case ('notFound') {
          <section class="card flex flex-col gap-3" role="alert" data-testid="not-found">
            <h2 class="text-lg font-semibold">{{ t.barcode.notFoundTitle }}</h2>
            <p class="muted">{{ t.barcode.notFound }}</p>
            <p class="muted text-sm">{{ code() }}</p>
            <div class="flex flex-wrap gap-4">
              <a
                class="link inline-flex min-h-11 items-center"
                routerLink="/search"
                [queryParams]="searchParams()"
              >
                {{ t.barcode.searchManually }}
              </a>
              <button type="button" class="link min-h-11" (click)="scanAgain()">
                {{ t.barcode.scanAgain }}
              </button>
            </div>
          </section>
        }
        @case ('result') {
          @if (product(); as p) {
            <section
              class="card flex flex-col gap-4"
              aria-labelledby="product-name"
              data-testid="product"
            >
              <div class="flex flex-wrap items-center gap-x-1">
                <span
                  class="inline-block rounded-full border border-[var(--color-line)] px-2 py-0.5 text-xs font-semibold"
                  >{{ t.barcode.source }}</span
                >
                @if (sourcesOn()) {
                  <app-source-info [foodId]="p.food.id" [name]="p.food.name" />
                }
              </div>
              <div>
                <h2 id="product-name" class="mt-2 text-lg font-semibold">{{ p.food.name }}</h2>
                <p class="muted text-sm">
                  @if (p.food.brand) {
                    {{ p.food.brand }}
                  }
                  @if (p.food.brand && p.quantity) {
                    ·
                  }
                  @if (p.quantity) {
                    {{ p.quantity }}
                  }
                </p>
              </div>

              <table class="w-full text-sm">
                <caption class="label text-left">
                  {{
                    t.barcode.per100
                  }}
                </caption>
                <tbody>
                  @for (n of nutrients; track n.key) {
                    <tr class="border-t border-[var(--color-line)]">
                      <th
                        scope="row"
                        class="py-1 text-left font-normal"
                        [class.pl-4]="n.key === 'sugar'"
                      >
                        {{ t.barcode.nutrients[n.key] }}
                      </th>
                      <td class="py-1 text-right" [attr.data-testid]="'n-' + n.key">
                        @if (p.food.per100g[n.key] === null) {
                          {{ t.barcode.missing }}
                        } @else {
                          @if (n.unit === 'g') {
                            {{ p.food.per100g[n.key] | nutrientGrams }} g
                          } @else {
                            {{ p.food.per100g[n.key] | daNumber: 1 }} {{ n.unit }}
                          }
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>

              <p class="muted text-xs">
                {{ t.barcode.attribution }}
                (<a
                  class="link"
                  href="https://opendatacommons.org/licenses/odbl/1-0/"
                  target="_blank"
                  rel="noopener"
                  >{{ t.barcode.license }}</a
                >) ·
                <a class="link" [href]="offUrl(p.barcode)" target="_blank" rel="noopener">{{
                  p.barcode
                }}</a>
                · {{ t.barcode.checkData }}
              </p>

              @if (!p.complete) {
                <div class="alert flex flex-col gap-2" role="alert" data-testid="incomplete">
                  <p class="font-semibold">{{ t.barcode.incomplete }}</p>
                  <p>{{ t.barcode.incompleteHint }}</p>
                  <a
                    class="link inline-flex min-h-11 items-center"
                    routerLink="/search"
                    [queryParams]="searchParams()"
                  >
                    {{ t.barcode.searchManually }}
                  </a>
                </div>
              } @else {
                <app-amount-picker
                  [per100g]="p.food.per100g"
                  [portionUnits]="p.food.portionUnits"
                  [initial]="initialAmount()"
                  (amountChange)="amount.set($event)"
                />
                <div>
                  <label class="label" for="meal">{{ t.barcode.meal }}</label>
                  <select id="meal" name="meal" class="input" [(ngModel)]="meal">
                    @for (m of meals; track m) {
                      <option [value]="m">{{ t.diary.meals[m] }}</option>
                    }
                  </select>
                </div>
                <button
                  type="button"
                  class="btn-primary"
                  [disabled]="!amount() || busy()"
                  (click)="save(p)"
                >
                  <app-icon name="check" />{{ busy() ? t.common.loading : t.barcode.save }}
                </button>
              }
            </section>
          }
        }
      }
    </main>
  `,
})
export class Barcode {
  protected readonly scanner = inject(BarcodeScanner);
  private readonly barcodes = inject(BarcodeService);
  private readonly diary = inject(DiaryService);
  private readonly router = inject(Router);
  private readonly profiles = inject(ProfileService);
  /** Beta "sources": ⓘ next to the product's source. */
  protected readonly sourcesOn = computed(() => hasBetaFeature(this.profiles.profile(), 'sources'));

  readonly dato = input<string | undefined>();
  readonly maaltid = input<string | undefined>();

  protected readonly t = da;
  protected readonly meals = MEAL_ORDER;
  protected readonly nutrients = NUTRIENTS;
  protected meal: Meal = mealForTime(new Date());
  protected manual = '';

  protected readonly view = signal<View>('scan');
  protected readonly code = signal<string | null>(null);
  protected readonly product = signal<BarcodeProduct | null>(null);
  protected readonly amount = signal<Amount | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly manualInvalid = signal(false);

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  private readonly date = computed(() => {
    const d = this.dato();
    return isValidDateString(d) ? d : localDateString();
  });
  protected readonly backParams = computed(() =>
    this.date() === localDateString() ? {} : { dato: this.date() },
  );
  protected readonly searchParams = computed(() => ({ dato: this.date(), maaltid: this.meal }));
  /** One serving from OFF if it has one, otherwise grams (the picker's 100 g default). */
  protected readonly initialAmount = computed<Amount | null>(() => {
    const serving = this.product()?.food.portionUnits.find((u) => u.unit === 'portion');
    return serving ? { grams: serving.grams, unit: 'portion', unitCount: 1 } : null;
  });

  constructor() {
    effect(() => {
      const m = MealSchema.safeParse(this.maaltid());
      if (m.success) this.meal = m.data;
    });
  }

  protected problemText(p: Exclude<CameraProblem, 'denied'>): string {
    return PROBLEM_TEXT[p];
  }

  protected offUrl(code: string): string {
    return `https://world.openfoodfacts.org/product/${code}`;
  }

  protected async toggleCamera(): Promise<void> {
    if (this.scanner.state() !== 'idle') {
      this.scanner.stop();
      return;
    }
    const video = this.video()?.nativeElement;
    if (!video) return;
    this.error.set(null);
    await this.scanner.start(video, (code) => void this.lookup(code));
  }

  protected submitManual(): void {
    const code = normalizeBarcode(this.manual);
    this.manualInvalid.set(code === null);
    if (code) void this.lookup(code);
  }

  protected scanAgain(): void {
    this.view.set('scan');
    this.product.set(null);
    this.amount.set(null);
    this.error.set(null);
  }

  async lookup(code: string): Promise<void> {
    this.scanner.stop();
    this.code.set(code);
    this.error.set(null);
    this.view.set('loading');
    try {
      const product = await this.barcodes.lookup(code);
      this.amount.set(null);
      this.product.set(product);
      this.view.set('result');
    } catch (err) {
      if (apiErrorCode(err) === 'NOT_FOUND') {
        this.view.set('notFound');
        return;
      }
      this.error.set(apiErrorMessage(err));
      this.view.set('scan');
    }
  }

  protected async save(p: BarcodeProduct): Promise<void> {
    const amount = this.amount();
    if (!amount) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.diary.add({
        date: this.date(),
        meal: this.meal,
        items: [{ foodId: p.food.id, ...amount, logSource: 'barcode' }],
      });
      await this.router.navigate(['/'], { queryParams: this.backParams() });
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
