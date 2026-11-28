import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ProteinSuggestions } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/** Beta "whatsMissing" (TODO 8.10): protein suggestions for a day, computed from FCDB. */
@Injectable({ providedIn: 'root' })
export class SuggestionsService {
  private readonly http = inject(HttpClient);

  async protein(date: string): Promise<ProteinSuggestions> {
    return ProteinSuggestions.parse(
      await firstValueFrom(this.http.get('/api/suggestions/protein', { params: { date } })),
    );
  }
}
