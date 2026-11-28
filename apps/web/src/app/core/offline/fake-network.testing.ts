/**
 * Fake online/offline for specs: overrides navigator.onLine and fires the window event the
 * browser would fire. Only imported by specs.
 */
export function setOnline(online: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

/** Back to jsdom's own navigator.onLine (always true). */
export function resetOnline(): void {
  delete (navigator as { onLine?: boolean }).onLine;
}
