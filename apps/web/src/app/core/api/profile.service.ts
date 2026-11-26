import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  type GoalInputSchema,
  GoalResultSchema,
  type Profile,
  ProfileResponse,
  type ProfileSaveInput,
} from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly _profile = signal<Profile | null | undefined>(undefined);

  /** undefined = not loaded yet, null = not onboarded. */
  readonly profile = this._profile.asReadonly();

  async load(force = false): Promise<Profile | null> {
    const current = this._profile();
    if (current !== undefined && !force) return current;
    const res = ProfileResponse.parse(await firstValueFrom(this.http.get('/api/profile')));
    this._profile.set(res.profile);
    return res.profile;
  }

  async calculate(input: GoalInputSchema): Promise<GoalResultSchema> {
    return GoalResultSchema.parse(
      await firstValueFrom(this.http.post('/api/profile/calculate', input)),
    );
  }

  async save(input: ProfileSaveInput): Promise<Profile | null> {
    const res = ProfileResponse.parse(await firstValueFrom(this.http.put('/api/profile', input)));
    this._profile.set(res.profile);
    return res.profile;
  }

  /** Call on logout so the next user does not see stale data. */
  clear(): void {
    this._profile.set(undefined);
  }
}

/** The user's local calendar date as YYYY-MM-DD (diary dates are local, SPEC.md 7). */
export function localDateString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
