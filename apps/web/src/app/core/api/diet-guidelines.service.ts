import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { DietGuidelinesWeek } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/** Beta "dietGuidelines" (TODO 8.4): the week compared with De officielle Kostråd. */
@Injectable({ providedIn: 'root' })
export class DietGuidelinesService {
  private readonly http = inject(HttpClient);

  /** Monday–Sunday around `week` (any date in the week). */
  async week(week: string): Promise<DietGuidelinesWeek> {
    return DietGuidelinesWeek.parse(
      await firstValueFrom(this.http.get('/api/diet-guidelines', { params: { week } })),
    );
  }
}
