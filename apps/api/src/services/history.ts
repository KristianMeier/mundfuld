import { and, eq, gte, lte, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { type HistoryResponse, dateRange, roundMacros } from '@mundfuld/shared';
import { diaryEntries } from '../db/schema.js';
import { loadProfile } from '../routes/profile.js';
import type { AppDb } from './food-search.js';

const sumOf = (col: AnyPgColumn) => sql<number>`coalesce(sum(${col}), 0)`.mapWith(Number);

/**
 * Daily totals for the user's own entries from `from` to `to` (inclusive). Dates are the
 * user's local calendar dates as stored, so no timezone conversion happens here.
 * Every date in the range gets a row; days without entries have entryCount 0.
 */
export async function getHistory(
  db: AppDb,
  userId: string,
  from: string,
  to: string,
): Promise<HistoryResponse> {
  const [rows, profile] = await Promise.all([
    db
      .select({
        date: diaryEntries.date,
        entryCount: sql<number>`count(*)`.mapWith(Number),
        kcal: sumOf(diaryEntries.kcal),
        protein: sumOf(diaryEntries.proteinG),
        carbs: sumOf(diaryEntries.carbsG),
        fat: sumOf(diaryEntries.fatG),
      })
      .from(diaryEntries)
      .where(
        and(
          eq(diaryEntries.userId, userId),
          gte(diaryEntries.date, from),
          lte(diaryEntries.date, to),
        ),
      )
      .groupBy(diaryEntries.date),
    loadProfile(db, userId),
  ]);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  return {
    from,
    to,
    targets: { kcal: profile?.kcalTarget ?? null, protein: profile?.proteinGTarget ?? null },
    days: dateRange(from, to).map((date) => {
      const r = byDate.get(date);
      return {
        date,
        entryCount: r?.entryCount ?? 0,
        totals: roundMacros({
          kcal: r?.kcal ?? 0,
          protein: r?.protein ?? 0,
          carbs: r?.carbs ?? 0,
          fat: r?.fat ?? 0,
        }),
      };
    }),
  };
}
