import { and, eq, sql } from 'drizzle-orm';
import {
  AI_GRAMS_MAX,
  AI_GRAMS_MIN,
  AUDIO_MAX_SECONDS,
  type ErrorCode,
  MULTI_MEAL_MAX_DAYS_BACK,
  type Meal,
  type ParseItem,
  type ParseResult,
  type ParseToolInput,
  type ParseToolItem,
  type SkippedItem,
  PARSE_TEXT_MAX,
  mealForTime,
  round1,
} from '@mundfuld/shared';
import { aiRequests } from '../db/schema.js';
import { AiError, type FoodParser, type InputType, type ParseCallResult } from './claude.js';
import type { AppDb } from './food-search.js';
import { matchItems } from './food-match.js';
import type { ImageMediaType } from './image.js';
import { type AudioInput, ScribeError, type Transcriber } from './scribe.js';

/**
 * AI logging pipeline: reserve rate-limit slot (or reuse a /transcribe row) → [Scribe] → Claude →
 * validate → match → update ai_requests.
 */

export const DEFAULT_AI_DAILY_LIMIT = 60;

export class LogError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 502 | 504,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const AI_ERRORS: Record<AiError['code'], { status: 502 | 504; message: string }> = {
  AI_TIMEOUT: { status: 504, message: 'Det tog for lang tid at forstå din tekst. Prøv igen.' },
  AI_FAILED: {
    status: 502,
    message: 'Vi kunne ikke forstå din tekst lige nu. Prøv igen, eller søg manuelt.',
  },
  AI_BAD_OUTPUT: {
    status: 502,
    message: 'Vi kunne ikke forstå din tekst lige nu. Prøv igen, eller søg manuelt.',
  },
};

/** The same failures, worded for a photo (M6). */
const PHOTO_AI_MESSAGES: Record<AiError['code'], string> = {
  AI_TIMEOUT: 'Det tog for lang tid at kigge på billedet. Prøv igen.',
  AI_FAILED: 'Vi kunne ikke kigge på billedet lige nu. Prøv igen, eller søg manuelt.',
  AI_BAD_OUTPUT: 'Vi kunne ikke kigge på billedet lige nu. Prøv igen, eller søg manuelt.',
};

/** Shown on the review screen when Claude found no food and gave no reason. */
const NO_FOOD: Record<InputType, string> = {
  text: 'Vi kunne ikke finde noget mad i det, du skrev.',
  voice: 'Vi kunne ikke finde noget mad i det, du sagde.',
  photo: 'Vi kunne ikke finde noget mad på billedet.',
  photo_voice: 'Vi kunne ikke finde noget mad på billedet eller i det, du sagde.',
};

export function rateLimitMessage(limit: number): string {
  return `Du har brugt dine ${limit} AI-logninger for det sidste døgn. Prøv igen senere, eller søg manuelt.`;
}

/** "2026-11-26T12:40" read as a wall-clock time (no time zone conversion). */
export function mealForLocalTime(localTime: string): Meal {
  const [date = '', time = ''] = localTime.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return mealForTime(new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0));
}

export type ParseDeps = {
  db: AppDb;
  parser: FoodParser;
  /** Speech → text (M5); only needed for voice. */
  transcriber?: Transcriber;
  dailyLimit: number;
};

type Reservation = {
  userId: string;
  inputModes: string[];
  transcript: string | null;
  model: string;
  limit: number;
};

/**
 * Reserves one AI request for the user BEFORE Claude is called: a 'pending' row is inserted only
 * if fewer than `limit` requests exist in the rolling 24 h (counted in the database – serverless
 * memory isn't shared). Done in one statement by reserve_ai_request() (migration 0006), which
 * serialises reservations per user, so parallel requests can't exceed the limit.
 * Returns the new row id, or null when the limit is reached.
 */
export async function reserveAiRequest(db: AppDb, r: Reservation): Promise<string | null> {
  // Input modes are plain words ('text', 'photo', …); passed as one string to avoid driver
  // differences in array parameters.
  const res = await db.execute(
    sql`select reserve_ai_request(${r.userId}, string_to_array(${r.inputModes.join(',')}, ','), ${r.transcript}, ${r.model}, ${r.limit}) as id`,
  );
  const rows = (res as unknown as { rows: { id: string | null }[] }).rows;
  return rows[0]?.id ?? null;
}

export type Completion = {
  model?: string;
  latencyMs: number;
  status: 'ok' | 'no_items' | 'error';
  errorCode?: string;
  inputTokens?: number;
  outputTokens?: number;
  scribeSeconds?: number;
};

export async function completeRequest(db: AppDb, id: string, c: Completion): Promise<void> {
  await db
    .update(aiRequests)
    .set({
      ...(c.model ? { model: c.model } : {}),
      latencyMs: c.latencyMs,
      status: c.status,
      errorCode: c.errorCode ?? null,
      inputTokens: c.inputTokens ?? null,
      outputTokens: c.outputTokens ?? null,
      ...(c.scribeSeconds !== undefined ? { scribeSeconds: c.scribeSeconds } : {}),
    })
    .where(eq(aiRequests.id, id));
}

/**
 * Validated Claude output → matched review items. Shared by the route and evals/run-evals.ts.
 * Grams outside 1–2000 are not believable for one item (SPEC.md 9.2.1): the item is not matched
 * but returned in `skipped`, so the review screen can tell the user (Claude's note may say it
 * was logged).
 */
/** Shown when a time word pointed more than 7 days back (beta "multiMeal", TODO 8.5). */
export const MULTI_MEAL_TOO_OLD_NOTE =
  'Jeg har lagt det på i dag – ret datoen, hvis det er forkert.';

/**
 * Beta "multiMeal": Claude's date_offset/meal for one item, sanitised. Offsets in the future
 * become today; more than 7 days back becomes today with a note (tooOld).
 */
export function itemWhen(item: ParseToolItem): {
  when: Pick<ParseItem, 'dateOffset' | 'meal'>;
  tooOld: boolean;
} {
  const raw = item.date_offset;
  let offset = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 0;
  let tooOld = false;
  if (offset > 0) offset = 0;
  if (offset < -MULTI_MEAL_MAX_DAYS_BACK) {
    offset = 0;
    tooOld = true;
  }
  return {
    when: {
      ...(offset !== 0 ? { dateOffset: offset } : {}),
      ...(item.meal ? { meal: item.meal } : {}),
    },
    tooOld,
  };
}

export async function matchParsedItems(
  db: AppDb,
  output: ParseToolInput,
  opts: { multiMeal?: boolean } = {},
): Promise<{ items: ParseItem[]; skipped: SkippedItem[]; tooOld?: boolean }> {
  const inRange = (g: number) => Number.isFinite(g) && g >= AI_GRAMS_MIN && g <= AI_GRAMS_MAX;
  const skipped = output.items
    .filter((i) => !inRange(i.grams))
    .map((i) => ({
      aiName: i.name_da,
      grams: Number.isFinite(i.grams) ? round1(i.grams) : 0,
      reason: 'grams_out_of_range' as const,
    }));
  const kept = output.items.filter((i) => inRange(i.grams));
  const items = await matchItems(db, kept);
  if (!opts.multiMeal) return { items, skipped };
  let tooOld = false;
  const withWhen = items.map((item, i) => {
    const w = itemWhen(kept[i] as ParseToolItem);
    tooOld ||= w.tooOld;
    return { ...item, ...w.when };
  });
  return { items: withWhen, skipped, tooOld };
}

// ---------------------------------------------------------------------------
// Voice (M5): /transcribe stores the transcript in a reserved row; the following parse reuses
// that row, so one voice logging counts as ONE AI request (rate limit and cost).
// ---------------------------------------------------------------------------

/** A /transcribe row can be parsed within this many minutes (the user edits the text meanwhile). */
export const TRANSCRIPT_REUSE_MINUTES = 30;
/** Recorders stop at 60 s, but containers round up a little. */
const AUDIO_SECONDS_SLACK = 2;

export const VOICE_MESSAGES = {
  tooLong: 'Optagelsen er for lang. Du kan højst tale i 60 sekunder.',
  transcriptTooLong:
    'Optagelsen blev for lang som tekst (højst 1.000 tegn). Prøv at fatte dig i korthed.',
  empty: 'Vi hørte ikke noget – prøv igen tættere på mikrofonen.',
  timeout: 'Det tog for lang tid at skrive din optagelse ned. Prøv igen.',
  failed: 'Vi kunne ikke skrive din optagelse ned lige nu. Prøv igen, eller skriv i stedet.',
  notFound: 'Optagelsen findes ikke. Optag igen.',
  alreadyParsed: 'Optagelsen er allerede brugt. Optag igen for at logge noget nyt.',
  expired: 'Optagelsen er for gammel. Optag igen.',
} as const;

const SCRIBE_ERRORS: Record<ScribeError['code'], { status: 422 | 502 | 504; message: string }> = {
  EMPTY_TRANSCRIPT: { status: 422, message: VOICE_MESSAGES.empty },
  AI_TIMEOUT: { status: 504, message: VOICE_MESSAGES.timeout },
  AI_FAILED: { status: 502, message: VOICE_MESSAGES.failed },
};

export function isAudioTooLong(seconds: number | null): boolean {
  return seconds !== null && seconds > AUDIO_MAX_SECONDS + AUDIO_SECONDS_SLACK;
}

function audioTooLong(): LogError {
  return new LogError(413, 'AUDIO_TOO_LONG', VOICE_MESSAGES.tooLong);
}

function requireTranscriber(deps: ParseDeps): Transcriber {
  if (!deps.transcriber) throw new Error('No transcriber configured');
  return deps.transcriber;
}

/**
 * Runs Scribe for a reserved row. Scribe failures mark the row as an error (with the billed
 * seconds when known) and become a LogError with a Danish message.
 */
async function transcribeForRow(
  deps: ParseDeps,
  rowId: string,
  audio: AudioInput,
  started: number,
): Promise<{ text: string; seconds: number | null }> {
  const transcriber = requireTranscriber(deps);
  try {
    const r = await transcriber.transcribe(audio);
    if (isAudioTooLong(r.seconds)) throw audioTooLong();
    return { text: r.text, seconds: r.seconds };
  } catch (err) {
    const seconds = err instanceof ScribeError ? err.seconds : null;
    try {
      await completeRequest(deps.db, rowId, {
        latencyMs: Date.now() - started,
        status: 'error',
        errorCode:
          err instanceof ScribeError || err instanceof LogError ? err.code : 'INTERNAL_ERROR',
        ...(seconds !== null ? { scribeSeconds: seconds } : {}),
      });
    } catch (logErr) {
      console.error('Could not update ai_requests:', String(logErr));
    }
    if (err instanceof ScribeError) {
      const mapped = SCRIBE_ERRORS[err.code];
      throw new LogError(mapped.status, err.code, mapped.message);
    }
    throw err;
  }
}

/**
 * POST /api/log/transcribe: reserve a row (input_modes {voice}) → Scribe → store transcript and
 * scribe_seconds with status 'transcribed'. The audio is never stored.
 */
export async function transcribeLog(
  deps: ParseDeps,
  userId: string,
  audio: AudioInput,
): Promise<{ transcript: string; aiRequestId: string }> {
  const transcriber = requireTranscriber(deps);
  const aiRequestId = await reserveAiRequest(deps.db, {
    userId,
    inputModes: ['voice'],
    transcript: null,
    model: transcriber.model,
    limit: deps.dailyLimit,
  });
  if (!aiRequestId) throw new LogError(429, 'RATE_LIMITED', rateLimitMessage(deps.dailyLimit));
  const started = Date.now();
  const { text, seconds } = await transcribeForRow(deps, aiRequestId, audio, started);
  await deps.db
    .update(aiRequests)
    .set({
      status: 'transcribed',
      transcript: text,
      scribeSeconds: seconds,
      latencyMs: Date.now() - started,
    })
    .where(eq(aiRequests.id, aiRequestId));
  return { transcript: text, aiRequestId };
}

/**
 * Takes over a /transcribe row for the parse: it must belong to the user, still be
 * 'transcribed' (not parsed before) and be recent. One UPDATE, so two parallel parses can't
 * both claim it. Returns the transcribe latency so far.
 */
export async function claimTranscribedRow(
  deps: ParseDeps,
  userId: string,
  id: string,
  text: string,
): Promise<number> {
  const [claimed] = await deps.db
    .update(aiRequests)
    .set({ status: 'pending', transcript: text, model: deps.parser.model })
    .where(
      and(
        eq(aiRequests.id, id),
        eq(aiRequests.userId, userId),
        eq(aiRequests.status, 'transcribed'),
        sql`${aiRequests.createdAt} > now() - make_interval(mins => ${TRANSCRIPT_REUSE_MINUTES})`,
      ),
    )
    .returning({ latencyMs: aiRequests.latencyMs });
  if (claimed) return claimed.latencyMs;

  const [row] = await deps.db
    .select({ status: aiRequests.status })
    .from(aiRequests)
    .where(and(eq(aiRequests.id, id), eq(aiRequests.userId, userId)));
  if (!row) throw new LogError(404, 'NOT_FOUND', VOICE_MESSAGES.notFound);
  if (row.status !== 'transcribed') {
    throw new LogError(409, 'ALREADY_PARSED', VOICE_MESSAGES.alreadyParsed);
  }
  throw new LogError(409, 'TRANSCRIPT_EXPIRED', VOICE_MESSAGES.expired);
}

// ---------------------------------------------------------------------------
// Parse
// ---------------------------------------------------------------------------

export type LogInput = {
  /** Typed text, or the (edited) transcript when aiRequestId is set. */
  text?: string;
  meal?: Meal;
  localTime: string;
  /** Reuse the row from /api/log/transcribe (voice). */
  aiRequestId?: string;
  /** Audio to transcribe first (multipart parse: transcribe + parse in one row). */
  audio?: AudioInput;
  /** Photo (M6, multipart). Only held in memory for the Claude call, never stored. */
  image?: ImageInput;
  /** Beta "multiMeal": the user has the switch on (the route checks the profile). */
  multiMeal?: boolean;
  /** Beta "canteen": canteen/buffet context for a photo (the route checks the profile). */
  canteen?: boolean;
};

export type ImageInput = { buffer: Buffer; mediaType: ImageMediaType };

/** Which row the parse writes to, and what Claude gets. */
type Prepared = { aiRequestId: string; text: string; type: InputType; baseLatencyMs: number };

/**
 * Claude's input type and the ai_requests.input_modes for a multipart/JSON input (SPEC 9.2.1):
 * text {text}, voice {voice}, photo {photo}, photo + voice {photo,voice}. A photo with typed text
 * (no audio) is sent to Claude as billede+tale (the text plays the role of the comment) and stored
 * as {photo,text}.
 */
export function inputKind(input: LogInput): { type: InputType; inputModes: string[] } {
  const hasText = !!input.text?.trim();
  if (input.image) {
    if (input.audio) return { type: 'photo_voice', inputModes: ['photo', 'voice'] };
    if (hasText) return { type: 'photo_voice', inputModes: ['photo', 'text'] };
    return { type: 'photo', inputModes: ['photo'] };
  }
  return input.audio
    ? { type: 'voice', inputModes: ['voice'] }
    : { type: 'text', inputModes: ['text'] };
}

async function prepare(deps: ParseDeps, userId: string, input: LogInput): Promise<Prepared> {
  if (input.aiRequestId) {
    const text = input.text ?? '';
    const baseLatencyMs = await claimTranscribedRow(deps, userId, input.aiRequestId, text);
    return { aiRequestId: input.aiRequestId, text, type: 'voice', baseLatencyMs };
  }

  const { type, inputModes } = inputKind(input);
  const aiRequestId = await reserveAiRequest(deps.db, {
    userId,
    inputModes,
    transcript: input.audio ? null : (input.text ?? null),
    model: deps.parser.model,
    limit: deps.dailyLimit,
  });
  if (!aiRequestId) throw new LogError(429, 'RATE_LIMITED', rateLimitMessage(deps.dailyLimit));
  if (!input.audio) return { aiRequestId, text: input.text ?? '', type, baseLatencyMs: 0 };

  const started = Date.now();
  const heard = await transcribeForRow(deps, aiRequestId, input.audio, started);
  // Written text sent along with the audio is added after the transcript.
  const text = [heard.text, input.text?.trim()].filter(Boolean).join('\n');
  const baseLatencyMs = Date.now() - started;
  await deps.db
    .update(aiRequests)
    .set({ transcript: text, scribeSeconds: heard.seconds, latencyMs: baseLatencyMs })
    .where(eq(aiRequests.id, aiRequestId));
  if (text.length > PARSE_TEXT_MAX) {
    await completeRequest(deps.db, aiRequestId, {
      latencyMs: baseLatencyMs,
      status: 'error',
      errorCode: 'AUDIO_TOO_LONG',
    });
    throw new LogError(413, 'AUDIO_TOO_LONG', VOICE_MESSAGES.transcriptTooLong);
  }
  return { aiRequestId, text, type, baseLatencyMs };
}

/**
 * AI logging for text (M4) and voice (M5); photo (M6) only adds input. The text/transcript is
 * stored in ai_requests.transcript (deleted after 30 days, M10 cron).
 */
export async function parseLog(
  deps: ParseDeps,
  userId: string,
  input: LogInput,
): Promise<ParseResult> {
  const { aiRequestId, text, type, baseLatencyMs } = await prepare(deps, userId, input);

  const started = Date.now();
  const latency = () => baseLatencyMs + (Date.now() - started);
  // Known once Claude has answered; kept for the error row if matching fails afterwards.
  let call: ParseCallResult | undefined;
  try {
    call = await deps.parser.parse({
      type,
      text,
      ...(input.image
        ? {
            image: {
              mediaType: input.image.mediaType,
              base64: input.image.buffer.toString('base64'),
            },
          }
        : {}),
      localTime: input.localTime,
      meal: input.meal ?? mealForLocalTime(input.localTime),
      mealChosenByUser: input.meal !== undefined,
      ...(input.multiMeal ? { multiMeal: true } : {}),
      ...(input.canteen && input.image ? { canteen: true } : {}),
    });
    const { items, skipped, tooOld } = await matchParsedItems(deps.db, call.output, {
      multiMeal: input.multiMeal === true,
    });
    await completeRequest(deps.db, aiRequestId, {
      model: call.model,
      latencyMs: latency(),
      status: items.length ? 'ok' : 'no_items',
      inputTokens: call.inputTokens,
      outputTokens: call.outputTokens,
    });

    const out: ParseResult = { aiRequestId, items, skipped };
    if (type === 'voice' || (type === 'photo_voice' && input.audio)) out.transcript = text;
    const note = [call.output.note, tooOld ? MULTI_MEAL_TOO_OLD_NOTE : null].filter(Boolean);
    if (note.length) out.note = note.join(' ');
    if (!items.length && !skipped.length) {
      out.noFoodReason = call.output.no_food_reason || NO_FOOD[type];
    }
    return out;
  } catch (err) {
    // Every failure after the reservation turns the pending row into an error row.
    const usage = err instanceof AiError ? err.usage : call;
    try {
      await completeRequest(deps.db, aiRequestId, {
        ...(call ? { model: call.model } : {}),
        latencyMs: latency(),
        status: 'error',
        errorCode: err instanceof AiError ? err.code : 'INTERNAL_ERROR',
        inputTokens: usage?.inputTokens,
        outputTokens: usage?.outputTokens,
      });
    } catch (logErr) {
      console.error('Could not update ai_requests:', String(logErr));
    }
    if (err instanceof AiError) {
      const mapped = AI_ERRORS[err.code];
      const message = input.image ? PHOTO_AI_MESSAGES[err.code] : mapped.message;
      throw new LogError(mapped.status, err.code, message);
    }
    throw err;
  }
}
