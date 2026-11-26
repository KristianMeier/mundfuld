import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { type ParseRequest, ParseResult, TranscribeResponse } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/** AI logging (SPEC.md F4). Text as JSON; voice is transcribed first, then parsed as text (M5). */
@Injectable({ providedIn: 'root' })
export class LogService {
  private readonly http = inject(HttpClient);

  /** `aiRequestId` from transcribe() makes the parse reuse that row (one voice log = one request). */
  async parseText(input: ParseRequest): Promise<ParseResult> {
    return ParseResult.parse(await firstValueFrom(this.http.post('/api/log/parse', input)));
  }

  /** Sends the recording as multipart field `audio`; the server never stores the audio. */
  async transcribe(audio: Blob, filename: string): Promise<TranscribeResponse> {
    const form = new FormData();
    form.append('audio', audio, filename);
    return TranscribeResponse.parse(
      await firstValueFrom(this.http.post('/api/log/transcribe', form)),
    );
  }
}

/** The browser's local wall-clock time as "YYYY-MM-DDTHH:mm" (no time zone). */
export function localTimeString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
