import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { DemoStartResponse } from '@mundfuld/shared';
import { aiRequests, diaryEntries, users } from '../db/schema.js';
import type { AppDb } from '../services/food-search.js';
import { insertDemoFoods } from '../../test/demo-foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';

const SECRET = 'test-cron-secret-0123456789abcdef';
let app: Express;
let db: AppDb;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({ cronSecret: SECRET }));
  await insertDemoFoods(db);
}, 60_000);
afterAll(() => close());

const PATHS = ['/api/cron/demo-cleanup', '/api/cron/transcript-cleanup'] as const;

describe('cron auth', () => {
  it.each(PATHS)('%s refuses requests without the right Bearer secret', async (path) => {
    expect((await request(app).get(path)).status).toBe(401);
    expect((await request(app).get(path).set('Authorization', 'Bearer wrong')).status).toBe(401);
    expect((await request(app).get(path).set('Authorization', SECRET)).status).toBe(401);
  });

  it('refuses everything when CRON_SECRET is not set', async () => {
    const noSecret = await createTestApp();
    try {
      const res = await request(noSecret.app)
        .get('/api/cron/demo-cleanup')
        .set('Authorization', 'Bearer ');
      expect(res.status).toBe(401);
    } finally {
      await noSecret.close();
    }
  }, 60_000);
});

const cron = (path: (typeof PATHS)[number]) =>
  request(app).get(path).set('Authorization', `Bearer ${SECRET}`);

describe('GET /api/cron/demo-cleanup', () => {
  it('deletes expired demo users with all their data, and nothing else', async () => {
    const fresh = DemoStartResponse.parse(
      (await request(app).post('/api/demo/start').send({})).body,
    );
    const old = DemoStartResponse.parse((await request(app).post('/api/demo/start').send({})).body);
    const { res } = await signUp(app);
    const realId = (res.body as { user: { id: string } }).user.id;
    await db
      .update(users)
      .set({ demoExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(users.id, old.user.id));

    const run = await cron('/api/cron/demo-cleanup');
    expect(run.status).toBe(200);
    expect(run.body).toEqual({ deletedDemoUsers: 1 });
    expect(run.headers['cache-control']).toBe('no-store');

    const ids = (await db.select({ id: users.id }).from(users)).map((u) => u.id);
    expect(ids).not.toContain(old.user.id);
    expect(ids).toContain(fresh.user.id);
    expect(ids).toContain(realId);
    const left = await db
      .select({ id: diaryEntries.id })
      .from(diaryEntries)
      .where(eq(diaryEntries.userId, old.user.id));
    expect(left).toEqual([]);

    // Idempotent: a second (duplicate) run deletes nothing.
    expect((await cron('/api/cron/demo-cleanup')).body).toEqual({ deletedDemoUsers: 0 });
  });
});

describe('GET /api/cron/transcript-cleanup', () => {
  it('nulls transcripts older than 30 days and keeps the rest of the row', async () => {
    const { res } = await signUp(app);
    const userId = (res.body as { user: { id: string } }).user.id;
    const row = (transcript: string, daysAgo: number) => ({
      userId,
      inputModes: ['text'],
      transcript,
      model: 'fake',
      latencyMs: 1,
      status: 'ok',
      createdAt: new Date(Date.now() - daysAgo * 24 * 3600_000),
    });
    const inserted = await db
      .insert(aiRequests)
      .values([row('gammel', 31), row('ny', 29)])
      .returning({ id: aiRequests.id });

    const run = await cron('/api/cron/transcript-cleanup');
    expect(run.status).toBe(200);
    expect(run.body.clearedTranscripts).toBeGreaterThanOrEqual(1);

    const rows = await db
      .select({ id: aiRequests.id, transcript: aiRequests.transcript, model: aiRequests.model })
      .from(aiRequests)
      .where(eq(aiRequests.userId, userId));
    expect(rows.find((r) => r.id === inserted[0]?.id)).toEqual({
      id: inserted[0]?.id,
      transcript: null,
      model: 'fake',
    });
    expect(rows.find((r) => r.id === inserted[1]?.id)?.transcript).toBe('ny');
    expect((await cron('/api/cron/transcript-cleanup')).body).toEqual({
      clearedTranscripts: 0,
      expiredInvitations: 0,
      expiredSharedMeals: 0,
      emptyHouseholds: 0,
    });
  });
});
