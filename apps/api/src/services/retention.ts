import { and, eq, isNotNull, lt } from 'drizzle-orm';
import { aiRequests, users } from '../db/schema.js';
import type { AppDb } from './food-search.js';

/**
 * Cron (a): deletes demo users whose 24 h are up. ON DELETE CASCADE removes sessions,
 * accounts, profile, diary, favourites, saved meals and AI requests. Idempotent.
 */
export async function deleteExpiredDemoUsers(db: AppDb, now = new Date()): Promise<number> {
  const deleted = await db
    .delete(users)
    .where(and(eq(users.isDemo, true), lt(users.demoExpiresAt, now)))
    .returning({ id: users.id });
  return deleted.length;
}

/** SPEC.md 11: transcripts (the user's own words) are kept for 30 days. */
export const TRANSCRIPT_RETENTION_DAYS = 30;

/** Cron (b): nulls ai_requests.transcript older than 30 days. Idempotent. */
export async function purgeOldTranscripts(db: AppDb, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - TRANSCRIPT_RETENTION_DAYS * 24 * 3600_000);
  const updated = await db
    .update(aiRequests)
    .set({ transcript: null })
    .where(and(lt(aiRequests.createdAt, cutoff), isNotNull(aiRequests.transcript)))
    .returning({ id: aiRequests.id });
  return updated.length;
}
