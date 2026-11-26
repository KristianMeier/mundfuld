import { describe, expect, it, vi } from 'vitest';
import { KEYTERMS_DA } from '../prompts/keyterms.da.js';
import { SCRIBE_URL, ScribeError, countWords, createScribeTranscriber } from './scribe.js';

const audio = { buffer: Buffer.from('fake-audio'), mimeType: 'audio/webm', filename: 'a.webm' };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Fake fetch: records the request, never calls ElevenLabs. */
function fakeFetch(respond: () => Promise<Response> | Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond();
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

describe('createScribeTranscriber', () => {
  it('sends model, Danish, keyterms (one field each) and the file with the API key header', async () => {
    const f = fakeFetch(() =>
      jsonResponse({
        language_code: 'dan',
        language_probability: 0.99,
        text: ' To rugbrød med leverpostej. ',
        words: [],
        audio_duration_secs: 3.4,
      }),
    );
    const scribe = createScribeTranscriber({ apiKey: 'test-key', fetch: f.fetch });
    const out = await scribe.transcribe(audio);

    expect(out).toEqual({ text: 'To rugbrød med leverpostej.', seconds: 3.4, model: 'scribe_v2' });
    const call = f.calls[0];
    expect(call?.url).toBe(SCRIBE_URL);
    expect(call?.init.method).toBe('POST');
    expect((call?.init.headers as Record<string, string>)['xi-api-key']).toBe('test-key');
    const form = call?.init.body as FormData;
    expect(form.get('model_id')).toBe('scribe_v2');
    expect(form.get('language_code')).toBe('dan');
    expect(form.get('tag_audio_events')).toBe('false');
    expect(form.getAll('keyterms')).toEqual([...KEYTERMS_DA]);
    const file = form.get('file') as File;
    expect(file.name).toBe('a.webm');
    expect(file.type).toBe('audio/webm');
  });

  it('falls back to the last word end when audio_duration_secs is missing', async () => {
    const f = fakeFetch(() =>
      jsonResponse({
        text: 'en banan',
        words: [
          { text: 'en', type: 'word', start: 0.1, end: 0.3 },
          { text: 'banan', type: 'word', start: 0.4, end: 1.2 },
        ],
      }),
    );
    const out = await createScribeTranscriber({ apiKey: 'k', fetch: f.fetch }).transcribe(audio);
    expect(out.seconds).toBe(1.2);
  });

  it('empty or one-word transcripts → EMPTY_TRANSCRIPT (with billed seconds)', async () => {
    for (const text of ['', '   ', 'Øh.', '…']) {
      const f = fakeFetch(() => jsonResponse({ text, words: [], audio_duration_secs: 2 }));
      const err = await createScribeTranscriber({ apiKey: 'k', fetch: f.fetch })
        .transcribe(audio)
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ScribeError);
      expect((err as ScribeError).code).toBe('EMPTY_TRANSCRIPT');
      expect((err as ScribeError).seconds).toBe(2);
    }
  });

  it('times out → AI_TIMEOUT (and aborts the request)', async () => {
    let signal: AbortSignal | undefined;
    const hanging = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          signal = init?.signal ?? undefined;
          signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
    );
    const scribe = createScribeTranscriber({
      apiKey: 'k',
      fetch: hanging as unknown as typeof fetch,
      timeoutMs: 20,
    });
    await expect(scribe.transcribe(audio)).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
    expect(signal?.aborted).toBe(true);
  });

  it('HTTP errors and network errors → AI_FAILED without logging the key', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const respond of [
      () => jsonResponse({ detail: [{ loc: ['body', 'file'], msg: 'bad', type: 'x' }] }, 422),
      () => jsonResponse({ detail: { status: 'invalid_api_key' } }, 401),
      () => Promise.reject(new TypeError('fetch failed')),
    ]) {
      const f = fakeFetch(respond);
      await expect(
        createScribeTranscriber({ apiKey: 'secret-key', fetch: f.fetch }).transcribe(audio),
      ).rejects.toMatchObject({ code: 'AI_FAILED' });
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-key');
    log.mockRestore();
  });
});

describe('countWords', () => {
  it('counts words with letters or digits only', () => {
    expect(countWords('to rugbrød – og 2 æg …')).toBe(5);
    expect(countWords('  ')).toBe(0);
  });
});

describe('KEYTERMS_DA', () => {
  it('stays within Scribe limits and at most 100 terms (no 20 s minimum billing)', () => {
    expect(KEYTERMS_DA.length).toBeGreaterThanOrEqual(80);
    expect(KEYTERMS_DA.length).toBeLessThanOrEqual(100);
    expect(new Set(KEYTERMS_DA).size).toBe(KEYTERMS_DA.length);
    for (const term of KEYTERMS_DA) {
      expect(term.length).toBeLessThanOrEqual(50);
      expect(term.split(/\s+/).length).toBeLessThanOrEqual(5);
      expect(term).not.toMatch(/[<>{}[\]\\]/);
      expect(term).toBe(term.trim());
    }
  });
});
