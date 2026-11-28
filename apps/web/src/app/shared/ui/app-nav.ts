import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { da } from '../i18n/da';
import { Icon } from './icon';
import { Logo } from './logo';

/** Pages without the app chrome (signed out, or the first-run goal step). */
const BARE = ['/login', '/signup', '/onboarding', '/samtykke'];
/** Top-level destinations: the phone tab bar is shown only here (sub-pages have a back button). */
const TOP_LEVEL = ['/', '/historik', '/indstillinger'];

function pathOf(url: string): string {
  return url.split(/[?#]/)[0] || '/';
}

/**
 * The app chrome (DESIGN.md "Tab bar"): a top bar with the logo and destinations from 768 px,
 * and a bottom tab bar on phones (Dagbog · Log mad · Historik · Indstillinger).
 */
@Component({
  selector: 'app-nav',
  imports: [RouterLink, RouterLinkActive, Icon, Logo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showChrome()) {
      <header
        class="sticky top-0 z-20 hidden border-b border-[var(--color-line)] bg-[var(--color-surface)]/85 backdrop-blur-md md:block"
      >
        <div class="mx-auto flex h-16 max-w-[1080px] items-center gap-6 px-8">
          <a routerLink="/" class="shrink-0" [attr.aria-label]="t.nav.diary">
            <app-logo [height]="26" />
          </a>
          <nav class="flex items-center gap-1" [attr.aria-label]="t.nav.label">
            @for (item of items; track item.path) {
              <a
                [routerLink]="item.path"
                routerLinkActive="!bg-[var(--color-accent-soft)] !text-[var(--color-accent)]"
                [routerLinkActiveOptions]="{ exact: item.path === '/' }"
                class="inline-flex h-10 items-center gap-2 rounded-full px-4 text-[15px] font-semibold text-[var(--color-ink-muted)] transition hover:text-[var(--color-ink)]"
              >
                <app-icon [name]="item.icon" [size]="18" />
                {{ item.label }}
              </a>
            }
          </nav>
          <a routerLink="/log" class="btn-primary btn-sm ml-auto w-auto px-4" data-testid="nav-log">
            <app-icon name="plus" [size]="18" />
            {{ t.nav.log }}
          </a>
        </div>
      </header>
    }
    @if (showTabs()) {
      <nav
        class="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--color-line)] bg-[var(--color-surface-raised)]/92 pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-float)] backdrop-blur-md md:hidden"
        [attr.aria-label]="t.nav.label"
        data-testid="tab-bar"
      >
        <div class="mx-auto grid h-16 max-w-[600px] grid-cols-4 items-center px-2">
          @for (item of tabs; track item.path) {
            @if (item.path === '/log') {
              <a
                routerLink="/log"
                class="mx-auto flex h-11 items-center gap-1 rounded-full bg-[var(--color-accent)] px-3.5 text-sm font-bold whitespace-nowrap text-[var(--color-accent-ink)] active:scale-95"
              >
                <app-icon name="plus" [size]="18" [stroke]="2.5" />
                {{ t.nav.log }}
              </a>
            } @else {
              <a
                [routerLink]="item.path"
                routerLinkActive="!text-[var(--color-accent)]"
                [routerLinkActiveOptions]="{ exact: item.path === '/' }"
                #rla="routerLinkActive"
                [attr.aria-current]="rla.isActive ? 'page' : null"
                class="flex h-full flex-col items-center justify-center gap-0.5 text-[12px] font-semibold text-[var(--color-ink-muted)]"
              >
                <app-icon [name]="item.icon" [size]="22" />
                {{ item.label }}
              </a>
            }
          }
        </div>
      </nav>
    }
  `,
})
export class AppNav {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  protected readonly t = da;

  protected readonly items = [
    { path: '/', label: da.nav.diary, icon: 'diary' },
    { path: '/historik', label: da.nav.history, icon: 'history' },
    { path: '/indstillinger', label: da.nav.settings, icon: 'settings' },
  ] as const;
  protected readonly tabs = [
    this.items[0],
    { path: '/log', label: da.nav.log, icon: 'plus' },
    this.items[1],
    this.items[2],
  ] as const;

  private readonly path = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => pathOf((e as NavigationEnd).urlAfterRedirects)),
    ),
    { initialValue: pathOf(this.router.url) },
  );

  protected readonly showChrome = computed(
    () => this.auth.isLoggedIn() && !BARE.some((p) => this.path().startsWith(p)),
  );
  protected readonly showTabs = computed(
    () => this.showChrome() && TOP_LEVEL.includes(this.path()),
  );
}
