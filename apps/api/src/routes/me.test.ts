import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, or, sql } from 'drizzle-orm';
import { ApiErrorBody, DataSourcesResponse, UserExport } from '@mundfuld/shared';
import {
  accounts,
  activities,
  aiRequests,
  dataSources,
  diaryEntries,
  favorites,
  places,
  householdInvitations,
  householdMembers,
  profiles,
  savedMealItems,
  savedMeals,
  sessions,
  sharedMealItems,
  sharedMeals,
  users,
} from '../db/schema.js';
import { foodId } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import type { AppDb } from '../services/food-search.js';

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let rugbrod: string; // FoodID 1671
let leverpostej: string; // FoodID 1010

beforeAll(async () => {
  ({ app, db, close } = await createTestApp());
  rugbrod = await foodId(db, '1671');
  leverpostej = await foodId(db, '1010');
}, 60_000);
afterAll(() => close());

const PASSWORD = 'korrekt-hest-1';

/** A user with a profile, diary entries, a favorite and an AI request with a transcript. */
async function fullUser(transcript = 'to rugbrød med leverpostej') {
  const { agent, res } = await signUp(app, { password: PASSWORD });
  const userId = (res.body as { user: { id: string } }).user.id;
  await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: 120 });
  const [ai] = await db
    .insert(aiRequests)
    .values({
      userId,
      inputModes: ['text'],
      transcript,
      model: 'fake-model',
      inputTokens: 100,
      outputTokens: 20,
      latencyMs: 900,
      status: 'ok',
    })
    .returning({ id: aiRequests.id });
  const saved = await agent.post('/api/diary/entries').send({
    date: '2026-11-26',
    meal: 'breakfast',
    aiRequestId: ai?.id,
    items: [
      { foodId: rugbrod, grams: 90, unit: 'skive', unitCount: 2, logSource: 'text' },
      { foodId: leverpostej, grams: 30, logSource: 'text' },
    ],
  });
  expect(saved.status).toBe(201);
  expect((await agent.post('/api/favorites').send({ foodId: rugbrod })).status).toBeLessThan(300);
  const savedMeal = await agent
    .post('/api/saved-meals')
    .send({ name: 'Min morgenmad', date: '2026-11-26', meal: 'breakfast' });
  expect(savedMeal.status).toBe(201);
  expect(
    (await agent.patch('/api/profile').send({ betaFeatures: ['garmin', 'canteen', 'household'] }))
      .status,
  ).toBe(200);
  // Beta "household": a partner joins via a link, a meal is shared, one link stays open.
  const partner = await signUp(app, { password: PASSWORD });
  await partner.agent.put('/api/profile').send({ kcalTarget: 1800, proteinGTarget: null });
  const link = await agent.post('/api/household/invitations');
  expect(link.status).toBe(201);
  expect(
    (await partner.agent.post('/api/household/invitations/accept').send({ token: link.body.token }))
      .status,
  ).toBe(200);
  const partnerId = (partner.res.body as { user: { id: string } }).user.id;
  const shared = await agent
    .post('/api/household/shares')
    .send({ date: '2026-11-26', meal: 'breakfast', toUserIds: [partnerId] });
  expect(shared.status).toBe(201);
  expect((await agent.post('/api/household/invitations')).status).toBe(201);
  const place = await agent.post('/api/places').send({ name: 'Kantinen' });
  expect(place.status).toBe(201);
  const atPlace = await agent.post('/api/diary/entries').send({
    date: '2026-11-26',
    meal: 'lunch',
    placeId: place.body.id,
    items: [{ foodId: rugbrod, grams: 45, logSource: 'photo' }],
  });
  expect(atPlace.status).toBe(201);
  const activity = await agent.post('/api/activities').send({
    activities: [
      {
        date: '2026-11-26',
        startedAt: '2026-11-26T06:30:00.000Z',
        sport: 'running',
        durationS: 2400,
        kcal: 450,
      },
    ],
  });
  expect(activity.status).toBe(201);
  return {
    agent,
    userId,
    partnerId,
    aiRequestId: ai?.id as string,
    placeId: place.body.id as string,
  };
}

/** Rows per user table (every table with a user_id, plus users itself). */
async function rowCounts(userId: string) {
  const n = async (q: Promise<unknown[]>) => (await q).length;
  return {
    users: await n(db.select({ id: users.id }).from(users).where(eq(users.id, userId))),
    sessions: await n(
      db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId)),
    ),
    accounts: await n(
      db.select({ id: accounts.id }).from(accounts).where(eq(accounts.userId, userId)),
    ),
    profiles: await n(
      db.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)),
    ),
    diaryEntries: await n(
      db.select({ id: diaryEntries.id }).from(diaryEntries).where(eq(diaryEntries.userId, userId)),
    ),
    favorites: await n(
      db.select({ id: favorites.foodId }).from(favorites).where(eq(favorites.userId, userId)),
    ),
    aiRequests: await n(
      db.select({ id: aiRequests.id }).from(aiRequests).where(eq(aiRequests.userId, userId)),
    ),
    savedMeals: await n(
      db.select({ id: savedMeals.id }).from(savedMeals).where(eq(savedMeals.userId, userId)),
    ),
    savedMealItems: await n(
      db
        .select({ id: savedMealItems.id })
        .from(savedMealItems)
        .innerJoin(savedMeals, eq(savedMeals.id, savedMealItems.savedMealId))
        .where(eq(savedMeals.userId, userId)),
    ),
    activities: await n(
      db.select({ id: activities.id }).from(activities).where(eq(activities.userId, userId)),
    ),
    places: await n(db.select({ id: places.id }).from(places).where(eq(places.userId, userId))),
    householdMembers: await n(
      db
        .select({ id: householdMembers.userId })
        .from(householdMembers)
        .where(eq(householdMembers.userId, userId)),
    ),
    householdInvitations: await n(
      db
        .select({ id: householdInvitations.id })
        .from(householdInvitations)
        .where(eq(householdInvitations.inviterId, userId)),
    ),
    sharedMeals: await n(
      db
        .select({ id: sharedMeals.id })
        .from(sharedMeals)
        .where(or(eq(sharedMeals.fromUserId, userId), eq(sharedMeals.toUserId, userId))),
    ),
    sharedMealItems: await n(
      db
        .select({ id: sharedMealItems.id })
        .from(sharedMealItems)
        .innerJoin(sharedMeals, eq(sharedMeals.id, sharedMealItems.sharedMealId))
        .where(or(eq(sharedMeals.fromUserId, userId), eq(sharedMeals.toUserId, userId))),
    ),
  };
}

describe('auth', () => {
  it.each([
    ['get', '/api/me/export'],
    ['get', '/api/me/sources'],
    ['delete', '/api/me'],
    ['patch', '/api/profile'],
  ] as const)('%s %s returns 401 without a session', async (method, path) => {
    const res = await request(app)[method](path).send({ confirm: 'SLET' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/me/export', () => {
  it('downloads everything about the user as JSON', async () => {
    const { agent, userId, partnerId, aiRequestId, placeId } = await fullUser();
    const res = await agent.get('/api/me/export').query({ dato: '2026-11-26' });
    // The household partner's id is never in my export.
    expect(JSON.stringify(res.body)).not.toContain(partnerId);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename=mundfuld-data-2026-11-26.json',
    );
    expect(res.headers['cache-control']).toBe('no-store');

    const data = UserExport.parse(res.body);
    expect(data.user.id).toBe(userId);
    expect(data.user.healthDataConsentAt).not.toBeNull();
    expect(data.profile).toMatchObject({
      kcalTarget: 2000,
      proteinGTarget: 120,
      betaFeatures: ['garmin', 'canteen', 'household'],
    });
    expect(data.household).toEqual({
      householdId: expect.any(String),
      joinedAt: expect.any(String),
    });
    expect(data.householdInvitations).toHaveLength(1);
    expect(data.sharedMeals).toEqual([
      expect.objectContaining({
        direction: 'sent',
        date: '2026-11-26',
        meal: 'breakfast',
        items: [
          expect.objectContaining({ foodId: rugbrod, grams: 90, unit: 'skive', unitCount: 2 }),
          expect.objectContaining({ foodName: 'Leverpostej', grams: 30 }),
        ],
      }),
    ]);
    expect(data.places).toEqual([
      expect.objectContaining({ id: placeId, name: 'Kantinen', lastUsedAt: expect.any(String) }),
    ]);
    expect(data.diaryEntries.filter((e) => e.placeId === placeId)).toHaveLength(1);
    expect(data.activities).toEqual([
      expect.objectContaining({
        date: '2026-11-26',
        startedAt: '2026-11-26T06:30:00.000Z',
        sport: 'running',
        durationS: 2400,
        kcal: 450,
        source: 'fit',
      }),
    ]);
    expect(data.diaryEntries.map((e) => e.foodName)).toEqual([
      'Rugbrød, fuldkorn, industrifremstillet',
      'Leverpostej',
      'Rugbrød, fuldkorn, industrifremstillet',
    ]);
    expect(data.diaryEntries[0]).toMatchObject({ unit: 'skive', unitCount: 2, aiRequestId });
    expect(data.favorites).toEqual([
      expect.objectContaining({
        foodId: rugbrod,
        foodName: 'Rugbrød, fuldkorn, industrifremstillet',
      }),
    ]);
    expect(data.aiRequests).toEqual([
      expect.objectContaining({ id: aiRequestId, transcript: 'to rugbrød med leverpostej' }),
    ]);
    expect(data.savedMeals).toEqual([
      expect.objectContaining({
        name: 'Min morgenmad',
        items: [
          expect.objectContaining({ foodId: rugbrod, grams: 90, unit: 'skive', unitCount: 2 }),
          expect.objectContaining({ foodName: 'Leverpostej' }),
        ],
      }),
    ]);
    expect(data.accounts).toEqual([expect.objectContaining({ providerId: 'credential' })]);
    expect(data.sessions.length).toBeGreaterThan(0);
  });

  it('never contains password hashes, session tokens or other users’ data', async () => {
    const other = await fullUser('hemmelig anden bruger');
    const { agent, userId } = await fullUser();
    const res = await agent.get('/api/me/export');
    const text = JSON.stringify(res.body);

    const [account] = await db.select().from(accounts).where(eq(accounts.userId, userId));
    const tokens = await db.select({ token: sessions.token }).from(sessions);
    expect(account?.password).toBeTruthy();
    expect(text).not.toContain(account?.password as string);
    expect(text).not.toContain(PASSWORD);
    for (const { token } of tokens) expect(text).not.toContain(token);
    expect(text).not.toMatch(/"(password|token|accessToken|refreshToken|idToken)"/);

    expect(text).not.toContain(other.userId);
    expect(text).not.toContain('hemmelig anden bruger');
  });

  it('names the file after today when no valid local date is given', async () => {
    const { agent } = await signUp(app);
    const res = await agent.get('/api/me/export').query({ dato: 'i-dag' });
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename=mundfuld-data-\d{4}-\d{2}-\d{2}\.json$/,
    );
    expect(UserExport.parse(res.body).profile).toBeNull();
  });
});

describe('GET /api/me/sources', () => {
  it('lists imported dataset versions', async () => {
    await db
      .insert(dataSources)
      .values({ name: 'fcdb', version: '6.1', doi: '10.11583/DTU.32312844' })
      .onConflictDoNothing();
    const { agent } = await signUp(app);
    const res = await agent.get('/api/me/sources');
    expect(res.status).toBe(200);
    expect(DataSourcesResponse.parse(res.body).sources).toEqual([
      expect.objectContaining({ name: 'fcdb', version: '6.1' }),
    ]);
  });
});

describe('DELETE /api/me', () => {
  it('every foreign key to users cascades on delete', async () => {
    // Guards future tables too: a new user table without ON DELETE CASCADE fails here.
    const result = await db.execute(sql`
      select tc.table_name, rc.delete_rule
      from information_schema.referential_constraints rc
      join information_schema.table_constraints tc on tc.constraint_name = rc.constraint_name
      join information_schema.constraint_column_usage ccu
        on ccu.constraint_name = rc.unique_constraint_name
      where ccu.table_name = 'users'
    `);
    const rows = (result as unknown as { rows: { table_name: string; delete_rule: string }[] })
      .rows;
    expect(rows.map((r) => r.table_name).sort()).toEqual(
      [
        'accounts',
        'activities',
        'ai_requests',
        'diary_entries',
        'favorites',
        'household_invitations',
        'household_members',
        'places',
        'profiles',
        'saved_meals',
        'sessions',
        // from_user_id and to_user_id
        'shared_meals',
        'shared_meals',
      ].sort(),
    );
    expect(rows.every((r) => r.delete_rule === 'CASCADE')).toBe(true);
  });

  it('requires the word SLET', async () => {
    const { agent, userId } = await fullUser();
    for (const body of [{}, { confirm: 'slet' }, { confirm: 'JA' }]) {
      const res = await agent.delete('/api/me').send(body);
      expect(res.status).toBe(400);
      expect(ApiErrorBody.parse(res.body).error.message).toMatch(/SLET/);
    }
    expect((await rowCounts(userId)).users).toBe(1);
  });

  it('deletes the user and every row in every user table, and leaves others intact', async () => {
    const other = await fullUser();
    const before = await rowCounts(other.userId);
    const { agent, userId } = await fullUser();
    expect(Object.values(await rowCounts(userId)).every((n) => n > 0)).toBe(true);

    const res = await agent.delete('/api/me').send({ confirm: 'SLET' });
    expect(res.status).toBe(204);
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(cookies.some((c) => /better-auth\.session_token=;.*Max-Age=0/i.test(c))).toBe(true);

    expect(await rowCounts(userId)).toEqual({
      users: 0,
      sessions: 0,
      accounts: 0,
      profiles: 0,
      diaryEntries: 0,
      favorites: 0,
      aiRequests: 0,
      savedMeals: 0,
      savedMealItems: 0,
      activities: 0,
      places: 0,
      householdMembers: 0,
      householdInvitations: 0,
      sharedMeals: 0,
      sharedMealItems: 0,
    });
    expect(await rowCounts(other.userId)).toEqual(before);
    expect((await other.agent.get('/api/history?from=2026-11-26&to=2026-11-26')).status).toBe(200);
  });

  it('the old session no longer works and the login is gone', async () => {
    const { agent } = await signUp(app, { email: 'slettes@example.com', password: PASSWORD });
    expect((await agent.delete('/api/me').send({ confirm: 'SLET' })).status).toBe(204);
    expect((await agent.get('/api/profile')).status).toBe(401);
    const login = await request(app)
      .post('/api/auth/sign-in/email')
      .set('Origin', 'http://localhost:3000')
      .send({ email: 'slettes@example.com', password: PASSWORD });
    expect(login.status).toBe(401);
  });
});

describe('PATCH /api/profile', () => {
  it('turns "Send automatisk" on and off and keeps the targets', async () => {
    const { agent } = await signUp(app);
    await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: null });
    const on = await agent.patch('/api/profile').send({ autoSendTranscript: true });
    expect(on.status).toBe(200);
    expect(on.body.profile).toEqual({
      kcalTarget: 2000,
      proteinGTarget: null,
      autoSendTranscript: true,
      betaFeatures: [],
    });
    const off = await agent.patch('/api/profile').send({ autoSendTranscript: false });
    expect(off.body.profile.autoSendTranscript).toBe(false);
  });

  it('creates a profile without targets if none exists', async () => {
    const { agent } = await signUp(app);
    const res = await agent.patch('/api/profile').send({ autoSendTranscript: true });
    expect(res.body.profile).toEqual({
      kcalTarget: null,
      proteinGTarget: null,
      autoSendTranscript: true,
      betaFeatures: [],
    });
  });

  it('switches beta features on and off without touching the other settings', async () => {
    const { agent } = await signUp(app);
    await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: null });
    await agent.patch('/api/profile').send({ autoSendTranscript: true });
    const on = await agent.patch('/api/profile').send({ betaFeatures: ['garmin'] });
    expect(on.status).toBe(200);
    expect(on.body.profile).toEqual({
      kcalTarget: 2000,
      proteinGTarget: null,
      autoSendTranscript: true,
      betaFeatures: ['garmin'],
    });
    expect((await agent.get('/api/profile')).body.profile.betaFeatures).toEqual(['garmin']);
    const off = await agent.patch('/api/profile').send({ betaFeatures: [] });
    expect(off.body.profile).toMatchObject({ autoSendTranscript: true, betaFeatures: [] });
  });

  it('ignores feature keys in the database that the app no longer knows', async () => {
    const { agent, res } = await signUp(app);
    const userId = (res.body as { user: { id: string } }).user.id;
    await db.insert(profiles).values({ userId, betaFeatures: ['retired-feature', 'garmin'] });
    expect((await agent.get('/api/profile')).body.profile.betaFeatures).toEqual(['garmin']);
  });

  it.each([
    [{}],
    [{ autoSendTranscript: 'ja' }],
    [{ betaFeatures: ['strava'] }],
    [{ betaFeatures: ['garmin', 'garmin'] }],
    [{ betaFeatures: 'garmin' }],
  ])('rejects %j', async (body) => {
    const { agent } = await signUp(app);
    expect((await agent.patch('/api/profile').send(body)).status).toBe(400);
  });
});
