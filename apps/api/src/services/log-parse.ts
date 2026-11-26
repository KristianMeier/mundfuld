import { and, count, eq, gt } from 'drizzle-orm';
import {
  AI_GRAMS_MAX,
  AI_GRAMS_MIN,
  type ErrorCode,
  type Meal,
  type ParseItem,
  type ParseRequest,
  type ParseResult,
  type ParseToolInput,
  mealForTime,
} from '@mundfuld/shared';
import { aiRequests } from '../db/schema.js';
import { AiError, type FoodParser, type InputType, type ParseCallResult } from './claude.js';
import type { AppDb } from './food-search.js';
import { matchItems } from './food-match.js';

/** AI logging pipeline: rate limit → Claude → validate → match → log in ai_requests. */

export const DEFAULT_AI_DAILY_LIMIT = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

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

/** Parses per user in the last 24 hours, counted in the database (serverless memory isn't shared). */
export async function recentAiRequests(
  db: AppDb,
  userId: string,
  now = new Date(),
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(aiRequests)
    .where(
      and(
        eq(aiRequests.userId, userId),
        gt(aiRequests.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  return Number(row?.n ?? 0);
}

/** "2026-11-26T12:40" read as a wall-clock time (no time zone conversion). */
export function mealForLocalTime(localTime: string): Meal {
  const [date = '', time = ''] = localTime.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return mealForTime(new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0));
}

export type ParseDeps = { db: AppDb; parser: FoodParser; dailyLimit: number };

type RequestLog = {
  userId: string;
  inputModes: string[];
  transcript: string | null;
  model: string;
  latencyMs: number;
  status: 'ok' | 'no_items' | 'error';
  errorCode?: string;
  inputTokens?: number;
  outputTokens?: number;
};

async function logRequest(db: AppDb, row: RequestLog): Promise<string> {
  const [inserted] = await db
    .insert(aiRequests)
    .values({ ...row, errorCode: row.errorCode ?? null })
    .returning({ id: aiRequests.id });
  return (inserted as { id: string }).id;
}

/**
 * Validated Claude output → matched review items. Shared by the route and evals/run-evals.ts.
 * Grams outside 1–2000 are not believable for one item (SPEC.md 9.2.1): the item is dropped.
 */
export async function matchParsedItems(db: AppDb, output: ParseToolInput): Promise<ParseItem[]> {
  const valid = output.items.filter(
    (i) => Number.isFinite(i.grams) && i.grams >= AI_GRAMS_MIN && i.grams <= AI_GRAMS_MAX,
  );
  return matchItems(db, valid);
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
  const used = await recentAiRequests(deps.db, userId);
  if (used >= deps.dailyLimit) {
    throw new LogError(
      429,
      'RATE_LIMITED',
      `Du har brugt dine ${deps.dailyLimit} AI-logninger for det sidste døgn. Prøv igen senere, eller søg manuelt.`,
    );
  }

  const inputModes = type === 'photo_voice' ? ['photo', 'voice'] : [type];
  const base = { userId, inputModes, transcript: req.text, model: deps.parser.model };
  const started = Date.now();
  let result: ParseCallResult;
  try {
    result = await deps.parser.parse({
      type,
      text: req.text,
      localTime: req.localTime,
      meal: req.meal ?? mealForLocalTime(req.localTime),
      mealChosenByUser: req.meal !== undefined,
    });
  } catch (err) {
    if (!(err instanceof AiError)) throw err;
    await logRequest(deps.db, {
      ...base,
      latencyMs: Date.now() - started,
      status: 'error',
      errorCode: err.code,
      ...err.usage,
    });
    const mapped = AI_ERRORS[err.code];
    throw new LogError(mapped.status, err.code, mapped.message);
  }

  const items = await matchParsedItems(deps.db, result.output);
  const aiRequestId = await logRequest(deps.db, {
    ...base,
    model: result.model,
    latencyMs: Date.now() - started,
    status: items.length ? 'ok' : 'no_items',
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
  });

  const out: ParseResult = { aiRequestId, items };
  if (result.output.note) out.note = result.output.note;
  if (!items.length) {
    out.noFoodReason =
      result.output.no_food_reason || 'Vi kunne ikke finde noget mad i det, du skrev.';
  }
  return out;
}
