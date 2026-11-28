import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  type AcceptSharedMealInput,
  CreatedInvitation,
  type DiaryEntry,
  EntriesResponse,
  HouseholdResponse,
  InvitationPreview,
  type Meal,
  type SharedMealSuggestion,
  SharedMealsResponse,
  ShareMealResponse,
} from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/**
 * Beta "household" (TODO 8.6 "Fælles aftensmad"). Invitation tokens travel in request bodies
 * only (the link carries them in the # fragment, which never reaches a server log).
 */
@Injectable({ providedIn: 'root' })
export class HouseholdService {
  private readonly http = inject(HttpClient);

  async get(): Promise<HouseholdResponse> {
    return HouseholdResponse.parse(await firstValueFrom(this.http.get('/api/household')));
  }

  async invite(): Promise<CreatedInvitation> {
    return CreatedInvitation.parse(
      await firstValueFrom(this.http.post('/api/household/invitations', {})),
    );
  }

  async revoke(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/household/invitations/${id}`));
  }

  async preview(token: string): Promise<InvitationPreview> {
    return InvitationPreview.parse(
      await firstValueFrom(this.http.post('/api/household/invitations/preview', { token })),
    );
  }

  async accept(token: string): Promise<HouseholdResponse> {
    return HouseholdResponse.parse(
      await firstValueFrom(this.http.post('/api/household/invitations/accept', { token })),
    );
  }

  async leave(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/household/membership'));
  }

  async share(date: string, meal: Meal, toUserIds: string[]): Promise<number> {
    return ShareMealResponse.parse(
      await firstValueFrom(this.http.post('/api/household/shares', { date, meal, toUserIds })),
    ).shared;
  }

  async incoming(): Promise<SharedMealSuggestion[]> {
    return SharedMealsResponse.parse(await firstValueFrom(this.http.get('/api/household/shares')))
      .suggestions;
  }

  async acceptShare(id: string, input: AcceptSharedMealInput): Promise<DiaryEntry[]> {
    return EntriesResponse.parse(
      await firstValueFrom(this.http.post(`/api/household/shares/${id}/accept`, input)),
    ).entries;
  }

  async dismissShare(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/household/shares/${id}`));
  }
}

/** The link to send: the token sits in the fragment, so it is never sent to a server. */
export function invitationLink(origin: string, token: string): string {
  return `${origin}/husstand#${token}`;
}
