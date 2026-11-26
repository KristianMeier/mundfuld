import { KEYTERMS_DA } from '../prompts/keyterms.da.js';

/**
 * Speech → text with ElevenLabs Scribe (SPEC.md 9.1). Verified against the API reference
 * (Nov 2026): https://elevenlabs.io/docs/api-reference/speech-to-text/convert
 *
 * POST https://api.elevenlabs.io/v1/speech-to-text, header `xi-api-key`, multipart fields
 * `model_id` (scribe_v2 = batch Scribe v2), `file`, `language_code` (Danish = "dan", ISO-639-3
 * as listed on the capabilities page), `tag_audio_events`, and `keyterms` – one form field per
 * term, as the official JS SDK sends it. The response has `text`, `words` and
 * `audio_duration_secs`; validation errors are 422 with `detail`.
 *
 * The audio is only passed through; it is never stored or logged.
 */

export const SCRIBE_URL = 'https://api.elevenlabs.io/v1/speech-to-text';
export const SCRIBE_MODEL = 'scribe_v2';
export const SCRIBE_LANGUAGE = 'dan';
export const SCRIBE_TIMEOUT_MS = 20_000;
/** Fewer words than this counts as "we heard nothing" (SPEC.md 9.1). */
export const MIN_TRANSCRIPT_WORDS = 2;

export type ScribeErrorCode = 'AI_TIMEOUT' | 'AI_FAILED' | 'EMPTY_TRANSCRIPT';

export class ScribeError extends Error {
  constructor(
    readonly code: ScribeErrorCode,
    message: string,
    /** Billed seconds when Scribe answered (EMPTY_TRANSCRIPT), for ai_requests.scribe_seconds. */
    readonly seconds: number | null = null,
  ) {
    super(message);
  }
}

export type AudioInput = { buffer: Uint8Array; mimeType: string; filename: string };

export type TranscriptionResult = {
  text: string;
  /** Audio length reported by Scribe (or from the last word), null if unknown. */
  seconds: number | null;
  model: string;
};

/** Anything that turns Danish speech into text. Injected so tests never call ElevenLabs. */
export interface Transcriber {
  readonly model: string;
  transcribe(audio: AudioInput): Promise<TranscriptionResult>;
}

type ScribeWord = { text?: string; type?: string; start?: number | null; end?: number | null };
type ScribeResponse = { text?: unknown; words?: ScribeWord[]; audio_duration_secs?: number | null };

/** Words that carry letters or digits ("…" and "–" don't count). */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

function secondsOf(body: ScribeResponse): number | null {
  if (typeof body.audio_duration_secs === 'number') return body.audio_duration_secs;
  const ends = (body.words ?? [])
    .map((w) => w.end)
    .filter((e): e is number => typeof e === 'number');
  return ends.length ? Math.max(...ends) : null;
}

export type ScribeOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  model?: string;
  languageCode?: string;
  keyterms?: readonly string[];
};

export function createScribeTranscriber(opts: ScribeOptions): Transcriber {
  const doFetch = opts.fetch ?? fetch;
  const model = opts.model ?? SCRIBE_MODEL;
  const timeoutMs = opts.timeoutMs ?? SCRIBE_TIMEOUT_MS;
  const keyterms = opts.keyterms ?? KEYTERMS_DA;

  return {
    model,
    async transcribe(audio) {
      const form = new FormData();
      form.append('model_id', model);
      form.append(
        'file',
        new Blob([audio.buffer as Uint8Array<ArrayBuffer>], { type: audio.mimeType }),
        audio.filename,
      );
      form.append('language_code', opts.languageCode ?? SCRIBE_LANGUAGE);
      form.append('tag_audio_events', 'false');
      for (const term of keyterms) form.append('keyterms', term);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let body: ScribeResponse;
      try {
        const res = await doFetch(SCRIBE_URL, {
          method: 'POST',
          headers: { 'xi-api-key': opts.apiKey },
          body: form,
          signal: controller.signal,
        });
        if (!res.ok) {
          // Only the status and the validation message – never the audio or the key.
          const detail = res.status === 422 ? ` ${(await res.text()).slice(0, 300)}` : '';
          console.error(`Scribe call failed: ${res.status}${detail}`);
          throw new ScribeError('AI_FAILED', `Scribe returned ${res.status}`);
        }
        body = (await res.json()) as ScribeResponse;
      } catch (err) {
        if (err instanceof ScribeError) throw err;
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          throw new ScribeError('AI_TIMEOUT', 'Scribe timed out');
        }
        console.error('Scribe call failed:', err instanceof Error ? err.name : String(err));
        throw new ScribeError('AI_FAILED', 'Scribe call failed');
      } finally {
        clearTimeout(timer);
      }

      const text = typeof body.text === 'string' ? body.text.trim() : '';
      const seconds = secondsOf(body);
      if (countWords(text) < MIN_TRANSCRIPT_WORDS) {
        throw new ScribeError('EMPTY_TRANSCRIPT', 'Transcript is empty or too short', seconds);
      }
      return { text, seconds, model };
    },
  };
}

/** MOCK_AI=true: a fixed transcript, never calls ElevenLabs. */
export const MOCK_TRANSCRIPT = 'to rugbrød med leverpostej og en kop kaffe';

export function createMockTranscriber(): Transcriber {
  return {
    model: 'mock-scribe',
    async transcribe() {
      return { text: MOCK_TRANSCRIPT, seconds: 3, model: 'mock-scribe' };
    },
  };
}

/** The transcriber for this environment: MOCK_AI=true → fake, else ElevenLabs Scribe. */
export function transcriberFromEnv(env: NodeJS.ProcessEnv = process.env): Transcriber {
  if (env['MOCK_AI'] === 'true') return createMockTranscriber();
  return createScribeTranscriber({ apiKey: env['ELEVENLABS_API_KEY'] ?? '' });
}
