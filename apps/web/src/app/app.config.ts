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
    ),
    provideHttpClient(withFetch()),
    // Start following the theme preference and system setting at boot.
    provideAppInitializer(() => void inject(ThemeService)),
  ],
};
