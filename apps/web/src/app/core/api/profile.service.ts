import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  type GoalsInput,
  type Profile,
  type ProfilePatchInput,
  ProfileResponse,
} from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly _profile = signal<Profile | null | undefined>(undefined);

  /** undefined = not loaded yet, null = onboarding not done. */
  readonly profile = this._profile.asReadonly();

  async load(force = false): Promise<Profile | null> {
    const current = this._profile();
    if (current !== undefined && !force) return current;
    const res = ProfileResponse.parse(await firstValueFrom(this.http.get('/api/profile')));
    this._profile.set(res.profile);
    return res.profile;
  }

  async saveGoals(input: GoalsInput): Promise<Profile | null> {
    const res = ProfileResponse.parse(await firstValueFrom(this.http.put('/api/profile', input)));
    this._profile.set(res.profile);
    return res.profile;
  }

  async patch(input: ProfilePatchInput): Promise<Profile | null> {
    const res = ProfileResponse.parse(await firstValueFrom(this.http.patch('/api/profile', input)));
    this._profile.set(res.profile);
    return res.profile;
  }

  /** Call on logout so the next user does not see stale data. */
  clear(): void {
    this._profile.set(undefined);
  }
}
