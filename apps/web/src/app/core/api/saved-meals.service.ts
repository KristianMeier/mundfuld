import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  type DiaryEntry,
  EntriesResponse,
  type Meal,
  SavedMeal,
  SavedMealsResponse,
} from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/** Saved meals (SPEC.md F8): "Gem som måltid" in the diary, one-tap logging in search. */
@Injectable({ providedIn: 'root' })
export class SavedMealsService {
  private readonly http = inject(HttpClient);

  async list(): Promise<SavedMeal[]> {
    return SavedMealsResponse.parse(await firstValueFrom(this.http.get('/api/saved-meals'))).meals;
  }

  /** Saves the foods and amounts of one diary meal under a name (the server copies them). */
  async saveFromDiary(name: string, date: string, meal: Meal): Promise<SavedMeal> {
    return SavedMeal.parse(
      await firstValueFrom(this.http.post('/api/saved-meals', { name, date, meal })),
    );
  }

  async log(id: string, date: string, meal: Meal): Promise<DiaryEntry[]> {
    return EntriesResponse.parse(
      await firstValueFrom(this.http.post(`/api/saved-meals/${id}/log`, { date, meal })),
    ).entries;
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/saved-meals/${id}`));
  }
}
