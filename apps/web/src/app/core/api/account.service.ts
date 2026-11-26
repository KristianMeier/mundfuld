import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  DELETE_ACCOUNT_CONFIRMATION,
  DataSourcesResponse,
  HistoryResponse,
  exportFileName,
} from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class HistoryService {
  private readonly http = inject(HttpClient);

  /** Daily totals from `from` to `to` (inclusive, local dates). */
  async range(from: string, to: string): Promise<HistoryResponse> {
    return HistoryResponse.parse(
      await firstValueFrom(this.http.get('/api/history', { params: { from, to } })),
    );
  }
}

/** The user's own account: export, deletion, data sources (SPEC.md F11). */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);

  /** Fetches the export and returns it as a file named mundfuld-data-YYYY-MM-DD.json. */
  async exportData(localDate: string): Promise<{ blob: Blob; fileName: string }> {
    const blob = await firstValueFrom(
      this.http.get('/api/me/export', { params: { dato: localDate }, responseType: 'blob' }),
    );
    return { blob, fileName: exportFileName(localDate) };
  }

  async deleteAccount(): Promise<void> {
    await firstValueFrom(
      this.http.delete('/api/me', { body: { confirm: DELETE_ACCOUNT_CONFIRMATION } }),
    );
  }

  async sources(): Promise<DataSourcesResponse['sources']> {
    return DataSourcesResponse.parse(await firstValueFrom(this.http.get('/api/me/sources')))
      .sources;
  }
}

/** Starts a browser download of a blob. */
export function downloadBlob(doc: Document, blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = fileName;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
