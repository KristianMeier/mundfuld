import {
  AI_GRAMS_MAX,
  AI_GRAMS_MIN,
  type ParseToolItem,
  type RefineChange,
  type RefineCurrentItem,
  type RefineRequest,
  type RefineResult,
  type RefineToolEdit,
  type SkippedItem,
  round1,
} from '@mundfuld/shared';
import { eq } from 'drizzle-orm';
import { aiRequests } from '../db/schema.js';
import { AiError, type RefineCallResult } from './claude.js';
import { portionUnitsWithSource } from './diary.js';
import type { AppDb } from './food-search.js';
import { householdUnit, matchItem, resolveGrams } from './food-match.js';
import {
  AI_ERRORS,
  LogError,
  type ParseDeps,
  claimTranscribedRow,
  completeRequest,
  mealForLocalTime,
  rateLimitMessage,
  reserveAiRequest,
} from './log-parse.js';

/**
 * Beta "refine" (TODO 8.2): reserve an AI request (or take over a /transcribe row for a spoken
 * correction) → Claude edit list → validate → match replaced/added items with the same code as
 * a parse → update ai_requests. Claude never returns nutrition; numbers come from the database.
 */

export const REFINE_FORBIDDEN = 'Slå “Ret med stemme eller tekst” til under Beta-features.';

const NOT_SUPPORTED = 'Rettelser er ikke tilgængelige lige nu. Ret listen selv.';

const inRange = (g: number | null | undefined): g is number =>
  typeof g === 'number' && Number.isFinite(g) && g >= AI_GRAMS_MIN && g <= AI_GRAMS_MAX;

/** An add/replace edit as a parse item, so it can go through the normal matching. */
function toParseItem(edit: RefineToolEdit, grams: number): ParseToolItem | null {
  const name = edit.name_da?.trim();
  if (!name) return null;
  return {
    name_da: name,
    search_terms: edit.search_terms ?? null,
    brand: edit.brand ?? null,
    unit: edit.unit ?? null,
    unit_count: edit.unit_count ?? null,
    grams,
    confidence: edit.confidence ?? 'medium',
  };
}

/**
 * Turns Claude's edits into changes the client can apply. Edits that don't make sense are
 * dropped instead of failing the whole answer: an index that is not in the list, a second edit
 * of the same row, add/replace without a name, or a missing amount. Grams outside 1–2000 g come
 * back in `skipped` (like a parse).
 */
export async function applyRefineEdits(
  db: AppDb,
  items: RefineCurrentItem[],
  edits: RefineToolEdit[],
): Promise<{ changes: RefineChange[]; skipped: SkippedItem[] }> {
  const touched = new Set<number>();
  const skipped: SkippedItem[] = [];
  const pending: Promise<RefineChange | null>[] = [];
  const validIndex = (i: number | null | undefined): i is number =>
    typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < items.length && !touched.has(i);
  const skip = (name: string, grams: number) =>
    skipped.push({
      aiName: name,
      grams: Number.isFinite(grams) ? round1(grams) : 0,
      reason: 'grams_out_of_range',
    });

  for (const edit of edits) {
    if (edit.op === 'add_item') {
      // A new item needs an amount; without one there is nothing to show.
      if (edit.grams === null || edit.grams === undefined) continue;
      const item = toParseItem(edit, edit.grams);
      if (!item) continue;
      if (!inRange(edit.grams)) {
        skip(item.name_da, edit.grams);
        continue;
      }
      pending.push(matchItem(db, item).then((matched) => ({ op: 'add_item', item: matched })));
      continue;
    }
    if (!validIndex(edit.index)) continue;
    const index = edit.index;
    const current = items[index] as RefineCurrentItem;
    if (edit.op === 'remove_item') {
      touched.add(index);
      pending.push(Promise.resolve({ op: 'remove_item', index }));
    } else if (edit.op === 'replace_item') {
      // "nej, det var sødmælk": the amount stays unless the user said a new one.
      const grams = edit.grams ?? current.grams;
      const item = toParseItem(edit, grams);
      if (!item) continue;
      touched.add(index);
      if (!inRange(grams)) {
        skip(item.name_da, grams);
        continue;
      }
      pending.push(
        matchItem(db, item).then((matched) => ({ op: 'replace_item', index, item: matched })),
      );
    } else {
      const grams = edit.grams;
      if (grams === null || grams === undefined) continue;
      touched.add(index);
      if (!inRange(grams)) {
        skip(current.name, grams);
        continue;
      }
      const item: ParseToolItem = {
        name_da: current.name,
        unit: edit.unit ?? null,
        unit_count: edit.unit_count ?? null,
        grams,
        confidence: 'high',
      };
      pending.push(
        portionUnitsWithSource(db, current.foodId ?? null).then((units) => {
          const household = householdUnit(item);
          return {
            op: 'update_quantity',
            index,
            quantity: {
              grams: resolveGrams(item, units),
              ...(household ? { unit: household.unit, unitCount: household.count } : {}),
            },
          };
        }),
      );
    }
  }
  const changes = (await Promise.all(pending)).filter((c): c is RefineChange => c !== null);
  return { changes, skipped };
}

export async function refineLog(
  deps: ParseDeps,
  userId: string,
  input: RefineRequest,
): Promise<RefineResult> {
  const refine = deps.parser.refine?.bind(deps.parser);
  if (!refine) throw new LogError(502, 'AI_FAILED', NOT_SUPPORTED);
  const voice = input.aiRequestId !== undefined;
  let aiRequestId: string;
  let baseLatencyMs = 0;
  if (input.aiRequestId) {
    baseLatencyMs = await claimTranscribedRow(deps, userId, input.aiRequestId, input.correction);
    aiRequestId = input.aiRequestId;
    await deps.db
      .update(aiRequests)
      .set({ inputModes: ['refine', 'voice'] })
      .where(eq(aiRequests.id, aiRequestId));
  } else {
    const id = await reserveAiRequest(deps.db, {
      userId,
      inputModes: ['refine', 'text'],
      transcript: input.correction,
      model: deps.parser.model,
      limit: deps.dailyLimit,
    });
    if (!id) throw new LogError(429, 'RATE_LIMITED', rateLimitMessage(deps.dailyLimit));
    aiRequestId = id;
  }

  const started = Date.now();
  const latency = () => baseLatencyMs + (Date.now() - started);
  let call: RefineCallResult | undefined;
  try {
    call = await refine({
      items: input.items,
      correction: input.correction,
      type: voice ? 'voice' : 'text',
      localTime: input.localTime,
      meal: input.meal ?? mealForLocalTime(input.localTime),
      mealChosenByUser: input.meal !== undefined,
    });
    const { changes, skipped } = await applyRefineEdits(deps.db, input.items, call.output.edits);
    await completeRequest(deps.db, aiRequestId, {
      model: call.model,
      latencyMs: latency(),
      status: changes.length ? 'ok' : 'no_items',
      inputTokens: call.inputTokens,
      outputTokens: call.outputTokens,
    });
    const out: RefineResult = { aiRequestId, changes, skipped };
    if (voice) out.transcript = input.correction;
    if (call.output.note) out.note = call.output.note;
    return out;
  } catch (err) {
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
      throw new LogError(mapped.status, err.code, mapped.message);
    }
    throw err;
  }
}
