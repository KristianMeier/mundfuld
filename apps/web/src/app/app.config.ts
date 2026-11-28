import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  type ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withNavigationErrorHandler,
} from '@angular/router';
import { routes } from './app.routes';
import { reloadOnStaleChunk } from './core/stale-chunks';
import { ThemeService } from './core/theme/theme.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // After a deploy, an open tab asks for JS files that no longer exist → reload once.
    provideRouter(
      routes,
      withComponentInputBinding(),
      withNavigationErrorHandler((e) => reloadOnStaleChunk(e)),
      // /privatliv#kontakt (the App Store support URL) scrolls to the section.
      withInMemoryScrolling({ anchorScrolling: 'enabled' }),
    ),
    provideHttpClient(withFetch()),
    // Start following the theme preference and system setting at boot.
    provideAppInitializer(() => void inject(ThemeService)),
  ],
};
