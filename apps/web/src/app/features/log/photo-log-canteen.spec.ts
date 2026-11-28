import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import type { ParseResult, Place } from '@mundfuld/shared';
import { PlaceService } from '../../core/api/places.service';
import { ProfileService } from '../../core/api/profile.service';
import { da } from '../../shared/i18n/da';
import { fakePhotoFile, installFakeCanvas } from './fake-image.testing';
import { PhotoLog, type PhotoParsed } from './photo-log';

/** Beta "canteen" (TODO 8.8) on the photo tabs. The API is HttpTestingController. */

const AI_ID = '66666666-6666-4666-8666-666666666666';
const PLACE_ID = '77777777-7777-4777-8777-777777777777';
const result: ParseResult = { aiRequestId: AI_ID, items: [], skipped: [], noFoodReason: 'Ingen.' };
const kantinen: Place = { id: PLACE_ID, name: 'Kantinen', lastUsedAt: '2026-11-25T11:30:00.000Z' };

describe('PhotoLog – beta "canteen"', () => {
  let http: HttpTestingController;
  const profile = signal<{ betaFeatures: string[] } | null>({ betaFeatures: ['canteen'] });

  beforeEach(async () => {
    vi.useFakeTimers();
    profile.set({ betaFeatures: ['canteen'] });
    await TestBed.configureTestingModule({
      imports: [PhotoLog],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ProfileService, useValue: { profile } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function render() {
    installFakeCanvas({});
    const fixture = TestBed.createComponent(PhotoLog);
    fixture.componentRef.setInput('withVoice', false);
    fixture.componentRef.setInput('date', '2026-11-26');
    fixture.componentRef.setInput('searchMeal', 'lunch');
    const parsed: PhotoParsed[] = [];
    fixture.componentInstance.parsed.subscribe((p) => parsed.push(p));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
    };
    const q = <T extends HTMLElement>(id: string) =>
      el.querySelector<T>(`[data-testid=${id}]`) as T;
    const pick = async () => {
      const input = q<HTMLInputElement>('camera-input');
      Object.defineProperty(input, 'files', { configurable: true, value: [fakePhotoFile()] });
      input.dispatchEvent(new Event('change'));
      await settle();
      await settle();
    };
    const toggle = async () => {
      q<HTMLInputElement>('canteen-toggle').click();
      await settle();
    };
    return { el, q, settle, pick, toggle, parsed };
  }

  it('is hidden without the beta switch', () => {
    profile.set({ betaFeatures: [] });
    const { q } = render();
    expect(q('canteen')).toBeNull();
  });

  it('sends canteen=true and the last used place goes with the result', async () => {
    const { q, settle, pick, toggle, parsed, el } = render();
    expect(q('canteen').textContent).toContain(da.canteen.toggle);
    await toggle();
    http.expectOne('/api/places').flush({ places: [kantinen] });
    await settle();
    // The place used last time is chosen again.
    expect(q<HTMLSelectElement>('canteen-place').value).toBe(PLACE_ID);
    expect(el.textContent).toContain(da.canteen.deletePlace('Kantinen'));

    await pick();
    q<HTMLButtonElement>('find').click();
    await settle();
    const req = http.expectOne('/api/log/parse');
    expect((req.request.body as FormData).get('canteen')).toBe('true');
    req.flush(result);
    await settle();
    expect(parsed).toEqual([{ result, source: 'photo', placeId: PLACE_ID }]);
  });

  it('without the toggle no canteen field and no place', async () => {
    const { q, settle, pick, parsed } = render();
    await pick();
    q<HTMLButtonElement>('find').click();
    await settle();
    const req = http.expectOne('/api/log/parse');
    expect((req.request.body as FormData).has('canteen')).toBe(false);
    req.flush(result);
    await settle();
    expect(parsed).toEqual([{ result, source: 'photo' }]);
  });

  it('saves a new place by name and selects it; "Intet sted" sends no place', async () => {
    const { q, settle, toggle, pick, parsed } = render();
    await toggle();
    http.expectOne('/api/places').flush({ places: [] });
    await settle();
    expect(q('canteen-place')).toBeNull();

    q<HTMLButtonElement>('canteen-add-place').click();
    await settle();
    q<HTMLButtonElement>('canteen-save-place').click();
    await settle();
    expect(q('canteen').textContent).toContain(da.canteen.emptyName);

    q<HTMLInputElement>('canteen-new-place').value = '  Kantinen ';
    q<HTMLButtonElement>('canteen-save-place').click();
    await settle();
    const created = http.expectOne('/api/places');
    expect(created.request.method).toBe('POST');
    expect(created.request.body).toEqual({ name: 'Kantinen' });
    created.flush({ ...kantinen, lastUsedAt: null });
    await settle();
    expect(q<HTMLSelectElement>('canteen-place').value).toBe(PLACE_ID);
    expect(q('canteen').textContent).toContain(da.canteen.saved('Kantinen'));

    const select = q<HTMLSelectElement>('canteen-place');
    select.value = '';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(TestBed.inject(PlaceService).activeId()).toBeNull();

    await pick();
    q<HTMLButtonElement>('find').click();
    await settle();
    const req = http.expectOne('/api/log/parse');
    expect((req.request.body as FormData).get('canteen')).toBe('true');
    req.flush(result);
    await settle();
    expect(parsed[0]?.placeId).toBeUndefined();
  });

  it('deletes the chosen place', async () => {
    const { q, settle, toggle } = render();
    await toggle();
    http.expectOne('/api/places').flush({ places: [kantinen] });
    await settle();
    q<HTMLButtonElement>('canteen-delete-place').click();
    await settle();
    const del = http.expectOne(`/api/places/${PLACE_ID}`);
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    await settle();
    expect(q('canteen-place')).toBeNull();
    expect(q('canteen').textContent).toContain(da.canteen.deleted('Kantinen'));
  });
});
