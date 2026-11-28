import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ApiErrorBody,
  type CopyMealInput,
  DiaryDay,
  type DiaryEntry,
  EntriesResponse,
  FoodDetail,
  FoodSearchResponse,
  FoodSourceInfo,
  type FoodSummary,
  type NewEntriesInput,
  type PatchEntryInput,
  RecentFoodsResponse,
  DiaryEntry as DiaryEntrySchema,
} from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';
import { da } from '../../shared/i18n/da';

/** The stable error code from an API error body (e.g. 'RATE_LIMITED'), or null. */
export function apiErrorCode(err: unknown): string | null {
  if (!(err instanceof HttpErrorResponse)) return null;
  const parsed = ApiErrorBody.safeParse(err.error);
  return parsed.success ? parsed.data.error.code : null;
}

/** Danish message from an API error body, or a generic one. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return da.common.networkError;
    const parsed = ApiErrorBody.safeParse(err.error);
    if (parsed.success) return parsed.data.error.message;
  }
  return da.common.genericError;
}

@Injectable({ providedIn: 'root' })
export class DiaryService {
  private readonly http = inject(HttpClient);

  async day(date: string): Promise<DiaryDay> {
    return DiaryDay.parse(await firstValueFrom(this.http.get('/api/diary', { params: { date } })));
  }

  async add(input: NewEntriesInput): Promise<DiaryEntry[]> {
    return EntriesResponse.parse(await firstValueFrom(this.http.post('/api/diary/entries', input)))
      .entries;
  }

  async patch(id: string, patch: PatchEntryInput): Promise<DiaryEntry> {
    return DiaryEntrySchema.parse(
      await firstValueFrom(this.http.patch(`/api/diary/entries/${id}`, patch)),
    );
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/diary/entries/${id}`));
  }

  async copy(input: CopyMealInput): Promise<DiaryEntry[]> {
    return EntriesResponse.parse(await firstValueFrom(this.http.post('/api/diary/copy', input)))
      .entries;
  }
}

@Injectable({ providedIn: 'root' })
export class FoodService {
  private readonly http = inject(HttpClient);

  async search(q: string, limit = 20): Promise<FoodSummary[]> {
    return FoodSearchResponse.parse(
      await firstValueFrom(this.http.get('/api/foods/search', { params: { q, limit } })),
    ).items;
  }

  /** Beta "canteen": with a place, the foods logged there come first (fromPlace of them). */
  async recent(placeId?: string | null): Promise<RecentFoodsResponse> {
    return RecentFoodsResponse.parse(
      await firstValueFrom(
        this.http.get('/api/foods/recent', placeId ? { params: { placeId } } : {}),
      ),
    );
  }

  async favorites(): Promise<FoodSummary[]> {
    return FoodSearchResponse.parse(await firstValueFrom(this.http.get('/api/favorites'))).items;
  }

  async detail(id: string): Promise<FoodDetail> {
    return FoodDetail.parse(await firstValueFrom(this.http.get(`/api/foods/${id}`)));
  }

  /** Beta "sources": where the food's numbers come from. */
  async source(id: string): Promise<FoodSourceInfo> {
    return FoodSourceInfo.parse(await firstValueFrom(this.http.get(`/api/foods/${id}/source`)));
  }

  async setFavorite(foodId: string, favorite: boolean): Promise<void> {
    if (favorite) await firstValueFrom(this.http.post('/api/favorites', { foodId }));
    else await firstValueFrom(this.http.delete(`/api/favorites/${foodId}`));
  }
}
