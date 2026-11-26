import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { da } from './shared/i18n/da';

describe('App', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function statusText(el: HTMLElement): string {
    return el.querySelector('[data-testid="health-status"]')?.textContent ?? '';
  }

  it('renders the Danish app name', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpMock.expectOne('/api/health');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain(
      da.appName,
    );
  });

  it('shows "connected" when the health check succeeds', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpMock.expectOne('/api/health').flush({
      status: 'ok',
      service: 'mundfuld-api',
      version: '0.1.0',
      time: new Date().toISOString(),
    });
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement as HTMLElement)).toContain(da.health.ok);
  });

  it('shows an error and a retry button when the API is down', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpMock.expectOne('/api/health').flush(null, { status: 503, statusText: 'Down' });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(statusText(el)).toContain(da.health.error);
    expect(el.querySelector('button')?.textContent).toContain(da.health.retry);
  });

  it('rejects a health payload that does not match the shared schema', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpMock.expectOne('/api/health').flush({ status: 'weird' });
    await fixture.whenStable();
    expect(statusText(fixture.nativeElement as HTMLElement)).toContain(da.health.error);
  });
});
