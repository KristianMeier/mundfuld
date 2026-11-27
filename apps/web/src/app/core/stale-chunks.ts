import type { NavigationError } from '@angular/router';

const RELOAD_KEY = 'mundfuld.chunkReloadAt';
const RELOAD_COOLDOWN_MS = 10_000;

/**
 * True when a lazy route's JS file could not be loaded. This happens when a tab was opened
 * before a deploy: the old file names no longer exist on the server.
 * Messages: Chrome/Edge, Safari, Firefox.
 */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk .* failed/i.test(
    message,
  );
}

type ReloadDeps = {
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  now: () => number;
  assign: (url: string) => void;
};

function browserDeps(): ReloadDeps {
  let storage: ReloadDeps['storage'];
  try {
    storage = window.sessionStorage;
  } catch {
    storage = null;
  }
  return { storage, now: () => Date.now(), assign: (url) => window.location.assign(url) };
}

/**
 * Router navigation error handler: on a stale chunk, load the target URL from scratch so the
 * browser gets the new index.html. At most once per 10 s, so a real outage does not loop.
 */
export function reloadOnStaleChunk(event: NavigationError, deps: ReloadDeps = browserDeps()): void {
  if (!isChunkLoadError(event.error)) return;
  try {
    const last = Number(deps.storage?.getItem(RELOAD_KEY) ?? 0);
    if (deps.now() - last < RELOAD_COOLDOWN_MS) return;
    deps.storage?.setItem(RELOAD_KEY, String(deps.now()));
  } catch {
    // Storage blocked: reload anyway; the cooldown is only a safety net.
  }
  deps.assign(event.url);
}
