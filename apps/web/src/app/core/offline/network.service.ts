import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/**
 * Whether the browser thinks it is online (`navigator.onLine` + the window's online/offline
 * events). "Online" can still mean a dead Wi-Fi; callers also treat HTTP status 0 as offline.
 */
@Injectable({ providedIn: 'root' })
export class NetworkService {
  private readonly _online = signal(true);
  private readonly listeners = new Set<() => void>();

  readonly online = this._online.asReadonly();

  constructor() {
    const win = inject(DOCUMENT).defaultView;
    this._online.set(win?.navigator.onLine ?? true);
    if (!win) return;
    const goOnline = () => {
      this._online.set(true);
      this.listeners.forEach((l) => l());
    };
    const goOffline = () => this._online.set(false);
    win.addEventListener('online', goOnline);
    win.addEventListener('offline', goOffline);
    inject(DestroyRef).onDestroy(() => {
      win.removeEventListener('online', goOnline);
      win.removeEventListener('offline', goOffline);
    });
  }

  /** Runs `fn` each time the browser comes back online; returns an unsubscribe function. */
  onOnline(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
