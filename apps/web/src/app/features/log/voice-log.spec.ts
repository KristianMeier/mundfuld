import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import {
  AUDIO_MAX_BYTES,
  AUDIO_MAX_SECONDS,
  type ParseResult,
  type Profile,
} from '@mundfuld/shared';
import { ProfileService } from '../../core/api/profile.service';
import { da } from '../../shared/i18n/da';
import {
  FakeAudioContext,
  FakeMediaRecorder,
  FakeStream,
  setMediaDevices,
} from './fake-media.testing';
import { VoiceLog } from './voice-log';

const AI_ID = '55555555-5555-4555-8555-555555555555';
const empty: ParseResult = { aiRequestId: AI_ID, items: [], skipped: [], noFoodReason: 'Ingen.' };

describe('VoiceLog', () => {
  let http: HttpTestingController;
  let stream: FakeStream;
  const getUserMedia = vi.fn();
  const profile = signal<Profile | null | undefined>({
    kcalTarget: null,
    proteinGTarget: null,
    autoSendTranscript: false,
    betaFeatures: [],
  });

  beforeEach(async () => {
    vi.useFakeTimers();
    FakeMediaRecorder.reset();
    FakeAudioContext.instances = [];
    stream = new FakeStream();
    getUserMedia.mockReset().mockResolvedValue(stream);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('isSecureContext', true);
    setMediaDevices(getUserMedia);
    profile.set({
      kcalTarget: null,
      proteinGTarget: null,
      autoSendTranscript: false,
      betaFeatures: [],
    });
    await TestBed.configureTestingModule({
      imports: [VoiceLog],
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
    setMediaDevices(undefined);
    vi.useRealTimers();
  });

  function render() {
    const fixture = TestBed.createComponent(VoiceLog);
    fixture.componentRef.setInput('meal', 'dinner');
    fixture.componentRef.setInput('date', '2026-11-26');
    fixture.componentRef.setInput('searchMeal', 'dinner');
    const parsed: ParseResult[] = [];
    const writeInstead: (string | undefined)[] = [];
    fixture.componentInstance.parsed.subscribe((r) => parsed.push(r));
    fixture.componentInstance.writeInstead.subscribe((t) => writeInstead.push(t));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async (ms = 0) => {
      await vi.advanceTimersByTimeAsync(ms);
      fixture.detectChanges();
    };
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
    const record = () => el.querySelector<HTMLButtonElement>('[data-testid=record]')!;
    const step = () => el.querySelector('[data-testid=step]')?.textContent?.trim();
    /** Start, record a while, stop: leaves the transcribe request pending. */
    const recordAndStop = async (ms = 2000) => {
      record().click();
      await settle();
      await settle(ms);
      record().click();
      await settle();
    };
    return { fixture, el, settle, button, record, step, recordAndStop, parsed, writeInstead };
  }

  it('explains the microphone and only asks for it on "Start optagelse"', async () => {
    const { el, record, settle, step } = render();
    expect(el.textContent).toContain(da.log.voice.micExplain);
    expect(record().textContent).toContain(da.log.voice.start);
    expect(getUserMedia).not.toHaveBeenCalled();
    record().click();
    await settle();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(record().textContent).toContain(da.log.voice.stop);
    expect(step()).toBe(da.log.steps.listening);
    expect(el.querySelector('[data-testid=step]')?.getAttribute('aria-live')).toBe('polite');
    await settle(5000);
    expect(el.querySelector('[data-testid=timer]')?.textContent).toContain('0:05');
    expect(el.querySelector('[data-testid=timer]')?.textContent).toContain('1:00');
    expect(el.querySelector('[data-testid=meter]')?.getAttribute('aria-hidden')).toBe('true');
    record().click();
    await settle();
    http.expectOne('/api/log/transcribe').flush({ transcript: 'kaffe', aiRequestId: AI_ID });
    await settle();
  });

  it('transcribes, lets the user edit, then parses with the aiRequestId', async () => {
    const { el, settle, step, button, recordAndStop, parsed } = render();
    await recordAndStop();
    expect(stream.tracks[0]?.stopped).toBe(true);
    expect(FakeAudioContext.instances[0]?.state).toBe('closed');
    expect(step()).toBe(da.log.steps.transcribing);

    const req = http.expectOne('/api/log/transcribe');
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    const file = body.get('audio') as File;
    expect(file.name).toBe('optagelse.webm');
    expect(file.size).toBe(1000);
    req.flush({ transcript: ' to rug brød med leverpostej ', aiRequestId: AI_ID });
    await settle();
    await settle();

    const ta = el.querySelector<HTMLTextAreaElement>('#voice-transcript')!;
    expect(el.querySelector('label[for=voice-transcript]')?.textContent).toContain(
      da.log.voice.transcriptLabel,
    );
    expect(ta.value).toBe('to rug brød med leverpostej');
    expect(document.activeElement).toBe(ta);
    expect(button(da.log.voice.recordAgain)).toBeDefined();

    ta.value = 'to rugbrød med leverpostej';
    ta.dispatchEvent(new Event('input'));
    await settle();
    button(da.log.voice.find)!.click();
    await settle();
    expect(step()).toBe(da.log.steps.matching);

    const parse = http.expectOne('/api/log/parse');
    expect(parse.request.body).toEqual({
      text: 'to rugbrød med leverpostej',
      meal: 'dinner',
      aiRequestId: AI_ID,
      localTime: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
    });
    parse.flush(empty);
    await settle();
    expect(parsed).toEqual([empty]);
  });

  it('skips the edit step when autoSendTranscript is on', async () => {
    profile.set({
      kcalTarget: null,
      proteinGTarget: null,
      autoSendTranscript: true,
      betaFeatures: [],
    });
    const { el, settle, recordAndStop, parsed } = render();
    await recordAndStop();
    http.expectOne('/api/log/transcribe').flush({ transcript: 'en banan', aiRequestId: AI_ID });
    await settle();
    expect(el.querySelector('#voice-transcript')).toBeNull();
    const parse = http.expectOne('/api/log/parse');
    expect(parse.request.body).toMatchObject({ text: 'en banan', aiRequestId: AI_ID });
    parse.flush(empty);
    await settle();
    expect(parsed).toEqual([empty]);
  });

  it('auto-send that fails shows the transcript to edit', async () => {
    profile.set({
      kcalTarget: null,
      proteinGTarget: null,
      autoSendTranscript: true,
      betaFeatures: [],
    });
    const { el, settle, recordAndStop } = render();
    await recordAndStop();
    http.expectOne('/api/log/transcribe').flush({ transcript: 'en banan', aiRequestId: AI_ID });
    await settle();
    http
      .expectOne('/api/log/parse')
      .flush(
        { error: { code: 'AI_TIMEOUT', message: 'Det tog for lang tid at forstå din tekst.' } },
        { status: 504, statusText: 'Gateway Timeout' },
      );
    await settle();
    expect(el.querySelector<HTMLTextAreaElement>('#voice-transcript')?.value).toBe('en banan');
    expect(el.querySelector('[data-testid=error]')?.textContent).toContain(
      'Det tog for lang tid at forstå din tekst.',
    );
  });

  it('stops at 60 seconds by itself and transcribes', async () => {
    const { record, settle } = render();
    record().click();
    await settle();
    await settle(AUDIO_MAX_SECONDS * 1000);
    expect(stream.tracks[0]?.stopped).toBe(true);
    http.expectOne('/api/log/transcribe').flush({ transcript: 'kaffe', aiRequestId: AI_ID });
    await settle();
  });

  it('rejects an oversize recording before sending it', async () => {
    FakeMediaRecorder.nextData = new Blob([new Uint8Array(AUDIO_MAX_BYTES + 1)]);
    const { el, recordAndStop, button } = render();
    await recordAndStop();
    http.expectNone('/api/log/transcribe');
    expect(el.querySelector('[data-testid=error]')?.textContent).toContain(da.log.voice.tooBig);
    expect(button(da.log.voice.recordAgain)).toBeDefined();
  });

  it('shows browser guidance when the microphone is denied', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    const { el, record, settle, button, writeInstead } = render();
    record().click();
    await settle();
    const problem = el.querySelector('[data-testid=problem]')!;
    expect(problem.getAttribute('role')).toBe('alert');
    expect(problem.textContent).toContain(da.log.voice.deniedTitle);
    expect(problem.textContent).toContain(da.log.voice.deniedChrome);
    expect(problem.textContent).toContain(da.log.voice.deniedSafari);
    expect(button(da.review.tryAgain)).toBeDefined();
    button(da.log.voice.writeInstead)!.click();
    expect(writeInstead).toEqual([undefined]);
  });

  it('offers "Skriv i stedet" when recording is not supported', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    const { el, record, settle, button, writeInstead } = render();
    record().click();
    await settle();
    expect(el.querySelector('[data-testid=problem]')?.textContent).toContain(
      da.log.voice.unsupported,
    );
    expect(button(da.review.tryAgain)).toBeUndefined();
    button(da.log.voice.writeInstead)!.click();
    expect(writeInstead).toEqual([undefined]);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('says so when there is no microphone', async () => {
    getUserMedia.mockRejectedValue(new DOMException('none', 'NotFoundError'));
    const { el, record, settle } = render();
    record().click();
    await settle();
    expect(el.querySelector('[data-testid=problem]')?.textContent).toContain(da.log.voice.noMic);
  });

  it('transcription timeout: shows the Danish message and "Prøv igen" resends the audio', async () => {
    const { el, settle, recordAndStop, button } = render();
    await recordAndStop();
    http.expectOne('/api/log/transcribe').flush(
      {
        error: {
          code: 'AI_TIMEOUT',
          message: 'Det tog for lang tid at skrive din optagelse ned.',
        },
      },
      { status: 504, statusText: 'Gateway Timeout' },
    );
    await settle();
    expect(el.querySelector('[data-testid=error]')?.textContent).toContain(
      'Det tog for lang tid at skrive din optagelse ned.',
    );
    button(da.review.tryAgain)!.click();
    await settle();
    const again = http.expectOne('/api/log/transcribe');
    expect((again.request.body as FormData).get('audio')).toBeInstanceOf(File);
    again.flush({ transcript: 'kaffe', aiRequestId: AI_ID });
    await settle();
    expect(el.querySelector<HTMLTextAreaElement>('#voice-transcript')?.value).toBe('kaffe');
  });

  it.each([
    ['EMPTY_TRANSCRIPT', 422, 'Vi hørte ikke noget – prøv igen tættere på mikrofonen.'],
    ['UNSUPPORTED_AUDIO', 415, 'Vi kan ikke læse den slags lydfil. Optag igen i appen.'],
    ['AUDIO_TOO_LONG', 413, 'Optagelsen er for lang. Du kan højst tale i 60 sekunder.'],
  ])('%s: shows the message with "Optag igen", not "Prøv igen"', async (code, status, message) => {
    const { el, settle, recordAndStop, button, record } = render();
    await recordAndStop();
    http
      .expectOne('/api/log/transcribe')
      .flush({ error: { code, message } }, { status, statusText: 'Error' });
    await settle();
    expect(el.querySelector('[data-testid=error]')?.textContent).toContain(message);
    expect(button(da.review.tryAgain)).toBeUndefined();
    button(da.log.voice.recordAgain)!.click();
    await settle();
    expect(document.activeElement).toBe(record());
  });

  it('RATE_LIMITED: no "Prøv igen" and no "Skriv i stedet", only "Søg manuelt"', async () => {
    const { el, settle, recordAndStop, button } = render();
    await recordAndStop();
    http
      .expectOne('/api/log/transcribe')
      .flush(
        { error: { code: 'RATE_LIMITED', message: 'Du har brugt dine 60 AI-logninger.' } },
        { status: 429, statusText: 'Too Many Requests' },
      );
    await settle();
    const alert = el.querySelector('[data-testid=error]')!.textContent ?? '';
    expect(alert).toContain('Du har brugt dine 60 AI-logninger.');
    expect(button(da.review.tryAgain)).toBeUndefined();
    expect(button(da.log.voice.writeInstead)).toBeUndefined();
    expect(alert).toContain(da.review.searchManually);
  });

  it('ALREADY_PARSED: shows the message; "Find maden" again parses the text without the id', async () => {
    const { el, settle, recordAndStop, button } = render();
    await recordAndStop();
    http.expectOne('/api/log/transcribe').flush({ transcript: 'kaffe', aiRequestId: AI_ID });
    await settle();
    button(da.log.voice.find)!.click();
    await settle();
    http
      .expectOne('/api/log/parse')
      .flush(
        { error: { code: 'ALREADY_PARSED', message: 'Optagelsen er allerede brugt.' } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    expect(el.querySelector('[data-testid=error]')?.textContent).toContain(
      'Optagelsen er allerede brugt.',
    );
    expect(button(da.review.tryAgain)).toBeUndefined();
    button(da.log.voice.find)!.click();
    await settle();
    const retry = http.expectOne('/api/log/parse');
    expect(retry.request.body.aiRequestId).toBeUndefined();
    expect(retry.request.body.text).toBe('kaffe');
    retry.flush(empty);
    await settle();
  });

  it('parse AI_FAILED: "Prøv igen" parses again as text', async () => {
    const { settle, recordAndStop, button } = render();
    await recordAndStop();
    http.expectOne('/api/log/transcribe').flush({ transcript: 'kaffe', aiRequestId: AI_ID });
    await settle();
    button(da.log.voice.find)!.click();
    await settle();
    http
      .expectOne('/api/log/parse')
      .flush(
        { error: { code: 'AI_FAILED', message: 'AI-tjenesten svarer ikke.' } },
        { status: 502, statusText: 'Bad Gateway' },
      );
    await settle();
    button(da.review.tryAgain)!.click();
    await settle();
    const retry = http.expectOne('/api/log/parse');
    expect(retry.request.body).not.toHaveProperty('aiRequestId');
    retry.flush(empty);
    await settle();
  });

  it('asks for text when the transcript is emptied', async () => {
    const { el, settle, recordAndStop, button } = render();
    await recordAndStop();
    http.expectOne('/api/log/transcribe').flush({ transcript: 'kaffe', aiRequestId: AI_ID });
    await settle();
    const ta = el.querySelector<HTMLTextAreaElement>('#voice-transcript')!;
    ta.value = '  ';
    ta.dispatchEvent(new Event('input'));
    await settle();
    button(da.log.voice.find)!.click();
    await settle();
    http.expectNone('/api/log/parse');
    expect(el.querySelector('#voice-transcript-error')?.textContent).toContain(
      da.log.voice.emptyTranscript,
    );
    expect(ta.getAttribute('aria-describedby')).toBe(
      'voice-transcript-hint voice-transcript-error',
    );
  });

  it('releases the microphone when the component is destroyed mid-recording', async () => {
    const { fixture, record, settle } = render();
    record().click();
    await settle();
    fixture.destroy();
    expect(stream.tracks[0]?.stopped).toBe(true);
    expect(FakeAudioContext.instances[0]?.state).toBe('closed');
    await vi.advanceTimersByTimeAsync(AUDIO_MAX_SECONDS * 1000);
    http.expectNone('/api/log/transcribe');
  });
});
