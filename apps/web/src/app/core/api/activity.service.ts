import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ActivitiesDay, AddActivitiesResponse, type NewActivity } from '@mundfuld/shared';
import { firstValueFrom } from 'rxjs';
import { da } from '../../shared/i18n/da';

/** A .FIT file the device could not read, with a Danish message. */
export class ActivityFileError extends Error {}

/**
 * Activities (beta "garmin", SPEC.md 15.1). `readFile` parses the .FIT/.zip IN THE BROWSER with
 * our own FIT decoder (loaded on demand as its own chunk); only the summary goes to the API.
 */
@Injectable({ providedIn: 'root' })
export class ActivityService {
  private readonly http = inject(HttpClient);

  async day(date: string): Promise<ActivitiesDay> {
    return ActivitiesDay.parse(
      await firstValueFrom(this.http.get('/api/activities', { params: { date } })),
    );
  }

  async add(activities: NewActivity[]): Promise<AddActivitiesResponse> {
    return AddActivitiesResponse.parse(
      await firstValueFrom(this.http.post('/api/activities', { activities })),
    );
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/activities/${id}`));
  }

  /** Reads the picked file on the device. Throws ActivityFileError with a Danish message. */
  async readFile(file: Blob): Promise<NewActivity[]> {
    const { FitParseError, parseActivityFile } = await import('@mundfuld/shared/fit');
    try {
      return parseActivityFile(new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      if (err instanceof FitParseError) throw new ActivityFileError(da.activity.errors[err.code]);
      throw new ActivityFileError(da.activity.errors.CORRUPT);
    }
  }
}
