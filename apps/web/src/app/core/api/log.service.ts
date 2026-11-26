import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { type ParseRequest, ParseResult } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/** AI logging (SPEC.md F4). M4: text only; M5/M6 send audio/image as multipart. */
@Injectable({ providedIn: 'root' })
export class LogService {
  private readonly http = inject(HttpClient);

  async parseText(input: ParseRequest): Promise<ParseResult> {
    return ParseResult.parse(await firstValueFrom(this.http.post('/api/log/parse', input)));
  }
}

/** The browser's local wall-clock time as "YYYY-MM-DDTHH:mm" (no time zone). */
export function localTimeString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
