import { eq, sql } from 'drizzle-orm';
import {
  AI_GRAMS_MAX,
  AI_GRAMS_MIN,
  type ErrorCode,
  type Meal,
  type ParseItem,
  type ParseRequest,
  type ParseResult,
  type ParseToolInput,
  type SkippedItem,
  mealForTime,
  round1,
} from '@mundfuld/shared';
import { aiRequests } from '../db/schema.js';
import { AiError, type FoodParser, type InputType, type ParseCallResult } from './claude.js';
import type { AppDb } from './food-search.js';
import { matchItems } from './food-match.js';

/** AI logging pipeline: reserve rate-limit slot → Claude → validate → match → update ai_requests. */

export const DEFAULT_AI_DAILY_LIMIT = 60;

export class LogError extends Error {
  constructor(
    readonly status: 429 | 502 | 504,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const AI_ERRORS: Record<AiError['code'], { status: 502 | 504; message: string }> = {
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

export type ParseDeps = { db: AppDb; parser: FoodParser; dailyLimit: number };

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

type Completion = {
  model?: string;
  latencyMs: number;
  status: 'ok' | 'no_items' | 'error';
  errorCode?: string;
  inputTokens?: number;
  outputTokens?: number;
};

async function completeRequest(db: AppDb, id: string, c: Completion): Promise<void> {
  await db
    .update(aiRequests)
    .set({
      ...(c.model ? { model: c.model } : {}),
      latencyMs: c.latencyMs,
      status: c.status,
      errorCode: c.errorCode ?? null,
      inputTokens: c.inputTokens ?? null,
      outputTokens: c.outputTokens ?? null,
    })
    .where(eq(aiRequests.id, id));
}

/**
 * Validated Claude output → matched review items. Shared by the route and evals/run-evals.ts.
 * Grams outside 1–2000 are not believable for one item (SPEC.md 9.2.1): the item is not matched
 * but returned in `skipped`, so the review screen can tell the user (Claude's note may say it
 * was logged).
 */
export async function matchParsedItems(
  db: AppDb,
  output: ParseToolInput,
): Promise<{ items: ParseItem[]; skipped: SkippedItem[] }> {
  const inRange = (g: number) => Number.isFinite(g) && g >= AI_GRAMS_MIN && g <= AI_GRAMS_MAX;
  const skipped = output.items
    .filter((i) => !inRange(i.grams))
    .map((i) => ({
      aiName: i.name_da,
      grams: Number.isFinite(i.grams) ? round1(i.grams) : 0,
      reason: 'grams_out_of_range' as const,
    }));
  const items = await matchItems(
    db,
    output.items.filter((i) => inRange(i.grams)),
  );
  return { items, skipped };
}

/**
 * Text logging (M4). Built around `type` so voice (M5) and photo (M6) only add input.
 * The text is stored in ai_requests.transcript (deleted after 30 days, M10 cron).
 */
export async function parseLog(
  deps: ParseDeps,
  userId: string,
  req: ParseRequest,
  type: InputType = 'text',
): Promise<ParseResult> {
  const aiRequestId = await reserveAiRequest(deps.db, {
    userId,
    inputModes: type === 'photo_voice' ? ['photo', 'voice'] : [type],
    transcript: req.text,
    model: deps.parser.model,
    limit: deps.dailyLimit,
  });
  if (!aiRequestId) throw new LogError(429, 'RATE_LIMITED', rateLimitMessage(deps.dailyLimit));

  const started = Date.now();
  // Known once Claude has answered; kept for the error row if matching fails afterwards.
  let call: ParseCallResult | undefined;
  try {
    call = await deps.parser.parse({
      type,
      text: req.text,
      localTime: req.localTime,
      meal: req.meal ?? mealForLocalTime(req.localTime),
      mealChosenByUser: req.meal !== undefined,
    });
    const { items, skipped } = await matchParsedItems(deps.db, call.output);
    await completeRequest(deps.db, aiRequestId, {
      model: call.model,
      latencyMs: Date.now() - started,
      status: items.length ? 'ok' : 'no_items',
      inputTokens: call.inputTokens,
      outputTokens: call.outputTokens,
    });

    const out: ParseResult = { aiRequestId, items, skipped };
    if (call.output.note) out.note = call.output.note;
    if (!items.length && !skipped.length) {
      out.noFoodReason =
        call.output.no_food_reason || 'Vi kunne ikke finde noget mad i det, du skrev.';
    }
    return out;
  } catch (err) {
    // Every failure after the reservation turns the pending row into an error row.
    const usage = err instanceof AiError ? err.usage : call;
    try {
      await completeRequest(deps.db, aiRequestId, {
        ...(call ? { model: call.model } : {}),
        latencyMs: Date.now() - started,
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
      throw new LogError(mapped.status, err.code, mapped.message);
    }
    throw err;
  }
}
