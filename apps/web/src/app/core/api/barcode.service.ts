import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BarcodeProduct, FoodSearchResponse, type FoodSummary } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';

/** Open Food Facts via our API (cache first on the server; never called while typing). */
@Injectable({ providedIn: 'root' })
export class BarcodeService {
  private readonly http = inject(HttpClient);

  async lookup(code: string): Promise<BarcodeProduct> {
    return BarcodeProduct.parse(
      await firstValueFrom(this.http.get(`/api/foods/barcode/${encodeURIComponent(code)}`)),
    );
  }

  /** "Søg også i Open Food Facts" – only on a button press. */
  async searchOff(q: string): Promise<FoodSummary[]> {
    return FoodSearchResponse.parse(
      await firstValueFrom(this.http.get('/api/foods/search/off', { params: { q } })),
    ).items;
  }
}
