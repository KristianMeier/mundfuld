import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { HealthResponse } from '@mundfuld/shared';
import { type Observable, map } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);

  /** Calls /api/health through the dev proxy (locally) or the Vercel rewrite (live). */
  check(): Observable<HealthResponse> {
    return this.http.get<unknown>('/api/health').pipe(map((body) => HealthResponse.parse(body)));
  }
}
