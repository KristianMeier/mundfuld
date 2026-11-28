import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { RecipeParseResult, type RecipeSaveInput, SavedMeal } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/** Beta "recipes" (TODO 8.7): parse a pasted recipe, save one serving as a saved meal. */
@Injectable({ providedIn: 'root' })
export class RecipesService {
  private readonly http = inject(HttpClient);

  async parse(text: string): Promise<RecipeParseResult> {
    return RecipeParseResult.parse(
      await firstValueFrom(this.http.post('/api/recipes/parse', { text })),
    );
  }

  /** Amounts for the whole recipe; the server divides them by `servings`. */
  async save(input: RecipeSaveInput): Promise<SavedMeal> {
    return SavedMeal.parse(await firstValueFrom(this.http.post('/api/recipes', input)));
  }
}
