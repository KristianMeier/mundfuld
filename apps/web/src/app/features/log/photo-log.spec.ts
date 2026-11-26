import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { LOG_UPLOAD_MAX_BYTES, type ParseResult } from '@mundfuld/shared';
import { da } from '../../shared/i18n/da';
import { fakePhotoFile, installFakeCanvas } from './fake-image.testing';
import {
  FakeAudioContext,
  FakeMediaRecorder,
  FakeStream,
  setMediaDevices,
} from './fake-media.testing';
import { PHOTO_STEP_DELAYS_MS } from './log-steps';
import { PhotoLog, type PhotoParsed } from './photo-log';

const AI_ID = '66666666-6666-4666-8666-666666666666';
const result: ParseResult = { aiRequestId: AI_ID, items: [], skipped: [], noFoodReason: 'Ingen.' };

describe('PhotoLog', () => {
  let http: HttpTestingController;
  const getUserMedia = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers();
    FakeMediaRecorder.reset();
    getUserMedia.mockReset().mockResolvedValue(new FakeStream());
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('isSecureContext', true);
    setMediaDevices(getUserMedia);
    await TestBed.configureTestingModule({
      imports: [PhotoLog],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setMediaDevices(undefined);
    vi.useRealTimers();
  });

  function render(withVoice: boolean, canvas: Parameters<typeof installFakeCanvas>[0] = {}) {
    const calls = installFakeCanvas(canvas);
    const fixture = TestBed.createComponent(PhotoLog);
    fixture.componentRef.setInput('withVoice', withVoice);
    fixture.componentRef.setInput('meal', 'dinner');
    fixture.componentRef.setInput('date', '2026-11-26');
    fixture.componentRef.setInput('searchMeal', 'dinner');
    const parsed: PhotoParsed[] = [];
    fixture.componentInstance.parsed.subscribe((p) => parsed.push(p));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async (ms = 0) => {
      await vi.advanceTimersByTimeAsync(ms);
      fixture.detectChanges();
    };
    const q = <T extends HTMLElement>(id: string) =>
      el.querySelector<T>(`[data-testid=${id}]`) as T;
    const step = () => q('step')?.textContent?.trim();
    /** Picks a file through the camera input, as the browser would. */
    const pick = async (file: File = fakePhotoFile()) => {
      const input = q<HTMLInputElement>('camera-input');
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new Event('change'));
      await settle();
      await settle();
    };
    return { fixture, el, settle, q, step, pick, parsed, calls };
  }

  /** The multipart body sent to /api/log/parse. */
  function form(req: { request: { body: unknown } }): FormData {
    return req.request.body as FormData;
  }

  it('offers camera (capture=environment) and gallery inputs for images', () => {
    const { q, el } = render(false);
    const camera = q<HTMLInputElement>('camera-input');
    const gallery = q<HTMLInputElement>('gallery-input');
    expect(camera.getAttribute('accept')).toBe('image/*');
    expect(camera.getAttribute('capture')).toBe('environment');
    expect(gallery.getAttribute('accept')).toBe('image/*');
    expect(gallery.hasAttribute('capture')).toBe(false);
    expect(el.textContent).toContain(da.log.photo.privacy);
    const click = vi.spyOn(gallery, 'click');
    q<HTMLButtonElement>('choose-photo').click();
    expect(click).toHaveBeenCalled();
  });

  it('Billede: compresses, shows a preview, sends ONE multipart call with the image', async () => {
    const { q, pick, step, settle, parsed, calls } = render(false);
    await pick();
    expect(calls.drawn).toEqual([{ width: 1568, height: 1176 }]);
    const preview = q<HTMLImageElement>('preview');
    expect(preview.getAttribute('src')).toBe('blob:preview-1');
    expect(preview.getAttribute('alt')).toBe(da.log.photo.preview);

    q<HTMLButtonElement>('find').click();
    await settle();
    expect(step()).toBe(da.log.steps.looking);
    expect(q('step').getAttribute('aria-live')).toBe('polite');
    const req = http.expectOne('/api/log/parse');
    expect(req.request.method).toBe('POST');
    const body = form(req);
    expect(body.get('meal')).toBe('dinner');
    expect(body.get('localTime')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect((body.get('image') as File).type).toBe('image/jpeg');
    expect(body.get('audio')).toBeNull();
    await settle(PHOTO_STEP_DELAYS_MS.photoOnly.matching);
    expect(step()).toBe(da.log.steps.matching);
    req.flush(result);
    await settle();
    expect(parsed).toEqual([{ result, source: 'photo' }]);
  });

  it('an unreadable file shows a Danish message and no request', async () => {
    const { pick, q, el } = render(false, { decodeFails: true, bitmap: true });
    class BrokenImage {
      onerror: (() => void) | null = null;
      set src(_u: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BrokenImage);
    await pick();
    expect(q('error').textContent).toContain(da.log.photo.unreadable);
    expect(el.querySelector('[data-testid=preview]')).toBeNull();
    http.expectNone('/api/log/parse');
  });

  it('too big after compression → Danish message', async () => {
    const { pick, q } = render(false, { outputBytes: 4 * 1024 * 1024 + 1 });
    await pick();
    expect(q('error').textContent).toContain(da.log.photo.tooBig);
  });

  it('server errors offer the right next step', async () => {
    const { pick, q, settle, el } = render(false);
    await pick();
    q<HTMLButtonElement>('find').click();
    await settle();
    http
      .expectOne('/api/log/parse')
      .flush(
        { error: { code: 'UNSUPPORTED_IMAGE', message: 'Vi kan ikke læse den slags billede.' } },
        { status: 415, statusText: 'Unsupported' },
      );
    await settle();
    expect(q('error').textContent).toContain('Vi kan ikke læse den slags billede.');
    const change = [...el.querySelectorAll('[data-testid=error] button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(change).toEqual([da.log.photo.changePhoto]);

    // A timeout can simply be retried with the same photo.
    (el.querySelector('[data-testid=error] button') as HTMLButtonElement).click();
    await settle();
    await pick();
    q<HTMLButtonElement>('find').click();
    await settle();
    http
      .expectOne('/api/log/parse')
      .flush(
        { error: { code: 'AI_TIMEOUT', message: 'Det tog for lang tid.' } },
        { status: 504, statusText: 'Timeout' },
      );
    await settle();
    const retry = el.querySelector('[data-testid=error] button') as HTMLButtonElement;
    expect(retry.textContent?.trim()).toBe(da.review.tryAgain);
    retry.click();
    await settle();
    http.expectOne('/api/log/parse').flush(result);
    await settle();
  });

  it('Billede + tale: photo first, then a comment; both go in ONE call as photo_voice', async () => {
    const { pick, q, settle, step, parsed } = render(true);
    expect(q('record')).toBeNull();
    await pick();
    expect(getUserMedia).not.toHaveBeenCalled();
    q<HTMLButtonElement>('record').click();
    await settle();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(step()).toBe(da.log.steps.listening);
    expect(q('record').textContent).toContain(da.log.photo.stopComment);
    await settle(3000);
    q<HTMLButtonElement>('record').click();
    await settle();
    await settle();
    expect(step()).toBe(da.log.steps.transcribing);
    const req = http.expectOne('/api/log/parse');
    const body = form(req);
    expect(body.get('image')).toBeInstanceOf(Blob);
    expect((body.get('audio') as File).name).toBe('optagelse.webm');
    await settle(PHOTO_STEP_DELAYS_MS.withVoice.looking);
    expect(step()).toBe(da.log.steps.looking);
    req.flush({ ...result, transcript: 'kun halvdelen' });
    await settle();
    expect(parsed[0]?.source).toBe('photo_voice');
  });

  it('Billede + tale can be sent without a comment (e.g. no microphone) as photo', async () => {
    const { pick, q, settle, parsed } = render(true);
    await pick();
    q<HTMLButtonElement>('send-without-comment').click();
    await settle();
    const req = http.expectOne('/api/log/parse');
    expect(form(req).get('audio')).toBeNull();
    req.flush(result);
    await settle();
    expect(parsed[0]?.source).toBe('photo');
  });

  it('an empty comment (EMPTY_TRANSCRIPT) offers "Optag igen" and keeps the photo', async () => {
    const { pick, q, settle, el } = render(true);
    await pick();
    q<HTMLButtonElement>('record').click();
    await settle(2000);
    q<HTMLButtonElement>('record').click();
    await settle();
    await settle();
    http
      .expectOne('/api/log/parse')
      .flush(
        { error: { code: 'EMPTY_TRANSCRIPT', message: 'Vi hørte ikke noget.' } },
        { status: 422, statusText: 'Unprocessable' },
      );
    await settle();
    expect(q('preview')).not.toBeNull();
    const again = el.querySelector('[data-testid=error] button') as HTMLButtonElement;
    expect(again.textContent?.trim()).toBe(da.log.photo.recordAgain);
  });

  it('refuses photo + comment over the request limit before sending', async () => {
    FakeMediaRecorder.nextData = new Blob([new Uint8Array(LOG_UPLOAD_MAX_BYTES - 200_000)]);
    const { pick, q, settle } = render(true);
    await pick();
    q<HTMLButtonElement>('record').click();
    await settle(2000);
    q<HTMLButtonElement>('record').click();
    await settle();
    await settle();
    http.expectNone('/api/log/parse');
    expect(q('error').textContent).toContain(da.log.photo.together);
  });

  it('drops the preview URL when the component goes away', async () => {
    const { pick, fixture, calls } = render(false);
    await pick();
    fixture.destroy();
    expect(calls.revoked).toEqual(['blob:preview-1']);
  });
});
