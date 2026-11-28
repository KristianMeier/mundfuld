import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Encoder, Profile } from '@garmin/fitsdk';
import { da } from '../../shared/i18n/da';
import { ActivityFileError, ActivityService } from './activity.service';

/** A real .FIT file, written by Garmin's SDK encoder (like scripts/make-fit-fixtures.ts). */
function runFitFile(): Uint8Array<ArrayBuffer> {
  const start = new Date('2026-11-22T07:30:00Z');
  const end = new Date(start.getTime() + 2800_000);
  const enc = new Encoder();
  // FIT global message numbers (FIT profile): file_id 0, session 18, record 20, activity 34.
  const M = { FILE_ID: 0, SESSION: 18, RECORD: 20, ACTIVITY: 34 } as const;
  const write = (num: number, msg: Record<string, unknown>) => enc.onMesg(num, msg as never);
  write(M.FILE_ID, {
    type: 'activity',
    manufacturer: 'development',
    product: 1,
    timeCreated: start,
  });
  write(M.RECORD, {
    timestamp: start,
    positionLat: 664_000_000,
    positionLong: 149_000_000,
    heartRate: 120,
  });
  write(M.SESSION, {
    messageIndex: 0,
    timestamp: end,
    startTime: start,
    totalElapsedTime: 2800,
    totalTimerTime: 2712,
    sport: 'running',
    totalCalories: 512,
  });
  write(M.ACTIVITY, {
    timestamp: end,
    numSessions: 1,
    type: 'manual',
    // Local time = UTC+1 (seconds since the FIT epoch 1989-12-31).
    localTimestamp: end.getTime() / 1000 - 631_065_600 + 3600,
  });
  return new Uint8Array(enc.close());
}
const runFit = runFitFile();

describe('ActivityService', () => {
  let service: ActivityService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ActivityService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('uses the FIT message numbers from the SDK profile', () => {
    expect(Profile.MesgNum['SESSION']).toBe(18);
    expect(Profile.MesgNum['ACTIVITY']).toBe(34);
  });

  it('parses a .FIT file in the browser into the summary only', async () => {
    const activities = await service.readFile(new Blob([runFit]));
    expect(activities).toEqual([
      {
        date: '2026-11-22',
        startedAt: '2026-11-22T07:30:00.000Z',
        sport: 'running',
        durationS: 2712,
        kcal: 512,
      },
    ]);
  });

  it('turns parser errors into Danish messages', async () => {
    await expect(service.readFile(new Blob(['ikke en fit-fil']))).rejects.toEqual(
      new ActivityFileError(da.activity.errors.NOT_FIT),
    );
  });

  it('sends only the summary to POST /api/activities', async () => {
    const activities = await service.readFile(new Blob([runFit]));
    const done = service.add(activities);
    const req = http.expectOne('/api/activities');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ activities });
    expect(JSON.stringify(req.request.body)).not.toMatch(/position|heart/i);
    req.flush({ added: [{ ...activities[0], id: 'a1', source: 'fit' }], duplicates: 0 });
    expect((await done).added).toHaveLength(1);
  });
});
