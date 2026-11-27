import { ChangeDetectionStrategy, Component } from '@angular/core';
import { da } from '../../shared/i18n/da';
import { Icon } from '../../shared/ui/icon';
import { Logo } from '../../shared/ui/logo';

/**
 * Frame for login and sign-up: logo and tagline above the form on phones; on desktop a spruce
 * brand panel (the same "plate" colour as the diary summary) beside the form.
 */
@Component({
  selector: 'app-auth-shell',
  imports: [Icon, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <aside
        class="relative hidden overflow-hidden bg-[var(--color-plate)] p-12 text-[var(--color-plate-ink)] lg:flex lg:flex-col lg:justify-between"
        aria-hidden="true"
      >
        <svg viewBox="0 0 100 100" class="size-12 text-[var(--color-plate-ring)]">
          <use href="#mf-mark" />
        </svg>
        <div class="max-w-[440px]">
          <p class="text-[44px] leading-[50px] font-extrabold tracking-[-0.02em]">
            {{ t.brand.headline }}
          </p>
          <ul class="mt-10 flex flex-col gap-5 text-lg font-medium">
            @for (f of features; track f.text) {
              <li class="flex items-center gap-4">
                <span
                  class="inline-flex size-11 items-center justify-center rounded-2xl bg-white/10 text-[var(--color-plate-ring)]"
                >
                  <app-icon [name]="f.icon" [size]="22" />
                </span>
                {{ f.text }}
              </li>
            }
          </ul>
        </div>
        <p class="text-sm text-[var(--color-plate-muted)]">{{ t.brand.footer }}</p>
        <svg width="0" height="0" class="absolute">
          <defs>
            <mask id="mf-bite">
              <rect width="100" height="100" fill="#fff" />
              <circle cx="83.3" cy="34.2" r="10.8" fill="#000" />
              <circle cx="87.5" cy="47.5" r="11.7" fill="#000" />
            </mask>
            <g id="mf-mark" fill="currentColor" mask="url(#mf-bite)">
              <circle cx="48.3" cy="47.5" r="40.8" />
              <path d="M62 80.5 L89.2 92.5 L81.8 70.5 Z" />
            </g>
          </defs>
        </svg>
      </aside>
      <main class="mx-auto flex w-full max-w-[440px] flex-col justify-center gap-6 px-5 py-10">
        <header class="flex flex-col gap-2">
          <h1><app-logo [height]="40" /></h1>
          <p class="muted text-[17px]">{{ t.tagline }}</p>
        </header>
        <ng-content />
      </main>
    </div>
  `,
})
export class AuthShell {
  protected readonly t = { ...da.auth, tagline: da.tagline };
  protected readonly features = [
    { icon: 'mic', text: da.auth.brand.voice },
    { icon: 'barcode', text: da.auth.brand.photo },
    { icon: 'shield', text: da.auth.brand.data },
  ] as const;
}
