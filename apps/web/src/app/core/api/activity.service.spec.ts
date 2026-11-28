import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RUN_SUMMARY, runFitBytes } from '@mundfuld/shared/testing/fit';
import { da } from '../../shared/i18n/da';
import { ActivityFileError, ActivityService } from './activity.service';

/** A FIT file from the shared test writer (cross-checked against Garmin’s SDK in packages/shared). */
const runFit = new Uint8Array(runFitBytes());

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

  it('parses a .FIT file in the browser into the summary only', async () => {
    const activities = await service.readFile(new Blob([runFit]));
    expect(activities).toEqual([RUN_SUMMARY]);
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
