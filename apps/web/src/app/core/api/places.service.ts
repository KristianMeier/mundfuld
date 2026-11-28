import { HttpClient } from '@angular/common/http';
import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { Place, PlacesResponse } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/**
 * Beta "canteen" (TODO 8.8): the user's saved places and the one they are at right now. The
 * active place lives in memory only (no browser storage); turning on "Kantine/buffet" picks the
 * most recently used place again, so "Seneste" shows what the user ate there first.
 */
@Injectable({ providedIn: 'root' })
export class PlaceService {
  // Resolved on first use: screens that only read the signals (settings, demo banner) then work
  // without an HttpClient provider, e.g. in their specs.
  private readonly injector = inject(Injector);
  private get http(): HttpClient {
    return this.injector.get(HttpClient);
  }

  readonly places = signal<Place[]>([]);
  readonly loaded = signal(false);
  /** The place entries are logged at; null = none. */
  readonly activeId = signal<string | null>(null);
  readonly active = computed(() => this.places().find((p) => p.id === this.activeId()) ?? null);
  /** The "Kantine/buffet" toggle on the photo tabs (kept across tabs and "Prøv igen"). */
  readonly canteenMode = signal(false);

  /** Loads the list (most recently used first). */
  async load(): Promise<Place[]> {
    const { places } = PlacesResponse.parse(await firstValueFrom(this.http.get('/api/places')));
    this.places.set(places);
    this.loaded.set(true);
    if (this.activeId() && !places.some((p) => p.id === this.activeId())) this.activeId.set(null);
    return places;
  }

  /** Loads once, then selects the most recently used place if none is active. */
  async activateRecent(): Promise<void> {
    const places = this.loaded() ? this.places() : await this.load();
    if (!this.activeId() && places[0]?.lastUsedAt) this.activeId.set(places[0].id);
  }

  /** Saves a place by name (an existing name returns that place) and makes it active. */
  async create(name: string): Promise<Place> {
    const place = Place.parse(await firstValueFrom(this.http.post('/api/places', { name })));
    this.places.update((list) => [place, ...list.filter((p) => p.id !== place.id)]);
    this.activeId.set(place.id);
    return place;
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/places/${id}`));
    this.places.update((list) => list.filter((p) => p.id !== id));
    if (this.activeId() === id) this.activeId.set(null);
  }

  /** After saving entries at the place: it moves to the top of the list. */
  markUsed(id: string): void {
    const now = new Date().toISOString();
    this.places.update((list) => {
      const place = list.find((p) => p.id === id);
      return place ? [{ ...place, lastUsedAt: now }, ...list.filter((p) => p.id !== id)] : list;
    });
  }

  /** Log out / account deleted. */
  clear(): void {
    this.places.set([]);
    this.loaded.set(false);
    this.activeId.set(null);
    this.canteenMode.set(false);
  }
}
