import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  ApiErrorBody,
  CreatedInvitation,
  DiaryDay,
  EntriesResponse,
  HOUSEHOLD_MAX_MEMBERS,
  HouseholdResponse,
  InvitationPreview,
  SharedMealsResponse,
  householdFirstName,
} from '@mundfuld/shared';
import {
  diaryEntries,
  householdInvitations,
  householdMembers,
  households,
  sharedMeals,
  users,
} from '../db/schema.js';
import { foodId } from '../../test/foods.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import type { AppDb } from '../services/food-search.js';
import { hashInvitationToken, purgeExpiredHouseholdData } from '../services/household.js';

// Many tests sign up 3–7 users (real Better Auth password hashing) – slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let rugbrod: string; // FoodID 1671
let leverpostej: string; // FoodID 1010

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({
    household: { invitationsPerHour: 1000, tokenChecksPerHour: 1000, sharesPerHour: 1000 },
  }));
  rugbrod = await foodId(db, '1671');
  leverpostej = await foodId(db, '1010');
}, 60_000);
afterAll(() => close());

type Agent = ReturnType<typeof request.agent>;
type User = { agent: Agent; id: string; email: string };

let n = 0;
/** A signed-up user with a profile and (by default) the "household" beta switched on. */
async function user(name = 'Anna Jensen', beta = true): Promise<User> {
  n += 1;
  const email = `husstand${n}-${Date.now()}@example.com`;
  const { agent, res } = await signUp(app, { name, email });
  await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: null });
  if (beta) await agent.patch('/api/profile').send({ betaFeatures: ['household'] });
  return { agent, id: (res.body as { user: { id: string } }).user.id, email };
}

async function invite(u: User): Promise<string> {
  const res = await u.agent.post('/api/household/invitations');
  expect(res.status).toBe(201);
  return CreatedInvitation.parse(res.body).token;
}

/** Two (or more) users in one household. */
async function household(...names: string[]): Promise<User[]> {
  const members = await Promise.all(names.map((name) => user(name)));
  const [first, ...rest] = members as [User, ...User[]];
  for (const m of rest) {
    const res = await m.agent.post('/api/household/invitations/accept').send({
      token: await invite(first),
    });
    expect(res.status).toBe(200);
  }
  return members;
}

async function logDinner(u: User, date = '2026-11-27') {
  const res = await u.agent.post('/api/diary/entries').send({
    date,
    meal: 'dinner',
    items: [
      { foodId: rugbrod, grams: 90, unit: 'skive', unitCount: 2, logSource: 'search' },
      { foodId: leverpostej, grams: 30, logSource: 'search' },
    ],
  });
  expect(res.status).toBe(201);
}

async function share(from: User, to: User[], date = '2026-11-27') {
  return from.agent
    .post('/api/household/shares')
    .send({ date, meal: 'dinner', toUserIds: to.map((u) => u.id) });
}

async function incoming(u: User) {
  const res = await u.agent.get('/api/household/shares');
  expect(res.status).toBe(200);
  return SharedMealsResponse.parse(res.body).suggestions;
}

async function diary(u: User, date = '2026-11-27') {
  return DiaryDay.parse((await u.agent.get('/api/diary').query({ date })).body);
}

const code = (res: { body: unknown }) => ApiErrorBody.parse(res.body).error.code;

describe('auth', () => {
  it.each([
    ['get', '/api/household'],
    ['post', '/api/household/invitations'],
    ['post', '/api/household/invitations/preview'],
    ['post', '/api/household/invitations/accept'],
    ['delete', '/api/household/membership'],
    ['get', '/api/household/shares'],
    ['post', '/api/household/shares'],
  ] as const)('%s %s returns 401 without a session', async (method, path) => {
    expect((await request(app)[method](path).send({})).status).toBe(401);
  });
});

describe('householdFirstName', () => {
  it('shows only the first word of the name and never anything from the email', () => {
    expect(householdFirstName('Anna Marie Jensen', 'anna@example.com')).toBe('Anna');
    expect(householdFirstName('anna.jensen', 'anna.jensen@example.com')).toBe('Mundfuld-bruger');
    expect(householdFirstName('anna@example.com', 'anna@example.com')).toBe('Mundfuld-bruger');
    expect(householdFirstName('  ', 'x@example.com')).toBe('Mundfuld-bruger');
  });
});

describe('invitations', () => {
  it('requires the beta switch to invite', async () => {
    const u = await user('Uden', false);
    const res = await u.agent.post('/api/household/invitations');
    expect(res.status).toBe(403);
    expect(code(res)).toBe('FORBIDDEN');
  });

  it('stores only a hash of the token, and the token is a 43-char random string', async () => {
    const u = await user();
    const res = await u.agent.post('/api/household/invitations');
    const { token, id } = CreatedInvitation.parse(res.body);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [row] = await db
      .select()
      .from(householdInvitations)
      .where(eq(householdInvitations.id, id));
    expect(row?.tokenHash).toBe(hashInvitationToken(token));
    expect(JSON.stringify(row)).not.toContain(token);
    // The token is never listed again.
    const list = await u.agent.get('/api/household');
    expect(JSON.stringify(list.body)).not.toContain(token);
    expect(HouseholdResponse.parse(list.body).invitations).toEqual([
      expect.objectContaining({ id }),
    ]);
  });

  it('expires after 7 days', async () => {
    const u = await user();
    const { expiresAt } = CreatedInvitation.parse(
      (await u.agent.post('/api/household/invitations')).body,
    );
    const days = (Date.parse(expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);
  });

  it('caps active invitations per user', async () => {
    const u = await user();
    for (let i = 0; i < 3; i += 1) await invite(u);
    const res = await u.agent.post('/api/household/invitations');
    expect(res.status).toBe(409);
    expect(code(res)).toBe('TOO_MANY');
  });

  it('shows the inviter’s first name – never the email – before accepting', async () => {
    const anna = await user('Anna Jensen');
    const bo = await user('Bo', false);
    const res = await bo.agent
      .post('/api/household/invitations/preview')
      .send({ token: await invite(anna) });
    expect(res.status).toBe(200);
    expect(InvitationPreview.parse(res.body)).toMatchObject({
      inviterFirstName: 'Anna',
      memberCount: 1,
    });
    expect(JSON.stringify(res.body)).not.toContain(anna.email);
    expect(JSON.stringify(res.body)).not.toContain('Jensen');
    expect(JSON.stringify(res.body)).not.toContain(anna.id);
    // Preview alone joins nothing.
    expect(HouseholdResponse.parse((await bo.agent.get('/api/household')).body).household).toBe(
      null,
    );
  });

  it('both must accept: accepting joins a household, uses up the link and turns on the beta', async () => {
    const anna = await user('Anna');
    const bo = await user('Bo', false);
    const token = await invite(anna);
    const res = await bo.agent.post('/api/household/invitations/accept').send({ token });
    expect(res.status).toBe(200);
    const h = HouseholdResponse.parse(res.body).household;
    expect(h?.members.map((m) => [m.firstName, m.isMe])).toEqual([
      ['Anna', false],
      ['Bo', true],
    ]);
    expect(JSON.stringify(res.body)).not.toContain(anna.email);
    expect((await bo.agent.get('/api/profile')).body.profile.betaFeatures).toEqual(['household']);

    const annaView = HouseholdResponse.parse((await anna.agent.get('/api/household')).body);
    expect(annaView.household?.id).toBe(h?.id);
    expect(annaView.invitations).toEqual([]);

    // Single use.
    const carl = await user('Carl');
    const again = await carl.agent.post('/api/household/invitations/accept').send({ token });
    expect(again.status).toBe(404);
    expect(code(again)).toBe('INVITATION_INVALID');
  });

  it('rejects unknown, malformed, expired and own links', async () => {
    const anna = await user();
    const bo = await user();
    const token = await invite(anna);

    const own = await anna.agent.post('/api/household/invitations/accept').send({ token });
    expect(own.status).toBe(400);

    const malformed = await bo.agent.post('/api/household/invitations/accept').send({ token: 'x' });
    expect(malformed.status).toBe(400);

    const unknown = await bo.agent
      .post('/api/household/invitations/accept')
      .send({ token: 'A'.repeat(43) });
    expect(code(unknown)).toBe('INVITATION_INVALID');

    await db
      .update(householdInvitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(householdInvitations.tokenHash, hashInvitationToken(token)));
    const expired = await bo.agent.post('/api/household/invitations/accept').send({ token });
    expect(code(expired)).toBe('INVITATION_INVALID');
    const preview = await bo.agent.post('/api/household/invitations/preview').send({ token });
    expect(code(preview)).toBe('INVITATION_INVALID');
  });

  it('a user in a household cannot join another one', async () => {
    const [anna, bo] = await household('Anna', 'Bo');
    const carl = await user('Carl');
    const res = await (bo as User).agent
      .post('/api/household/invitations/accept')
      .send({ token: await invite(carl) });
    expect(res.status).toBe(409);
    expect(code(res)).toBe('ALREADY_IN_HOUSEHOLD');
    const same = await (bo as User).agent
      .post('/api/household/invitations/accept')
      .send({ token: await invite(anna as User) });
    expect(code(same)).toBe('ALREADY_IN_HOUSEHOLD');
  });

  it(`holds at most ${HOUSEHOLD_MAX_MEMBERS} members`, async () => {
    const members = await household('A', 'B', 'C', 'D', 'E');
    const first = members[0] as User;
    // Two links made while there is room for one more.
    const [one, two] = [await invite(first), await invite(first)];
    const f = await user('F');
    const g = await user('G');
    expect(
      (await f.agent.post('/api/household/invitations/accept').send({ token: one })).status,
    ).toBe(200);
    const late = await g.agent.post('/api/household/invitations/accept').send({ token: two });
    expect(late.status).toBe(409);
    expect(code(late)).toBe('HOUSEHOLD_FULL');
    const res = await first.agent.post('/api/household/invitations');
    expect(res.status).toBe(409);
    expect(code(res)).toBe('HOUSEHOLD_FULL');
  });

  it('only the inviter can withdraw a link', async () => {
    const anna = await user();
    const bo = await user();
    const { id } = CreatedInvitation.parse(
      (await anna.agent.post('/api/household/invitations')).body,
    );
    expect((await bo.agent.delete(`/api/household/invitations/${id}`)).status).toBe(404);
    expect((await anna.agent.delete(`/api/household/invitations/${id}`)).status).toBe(204);
  });

  it('demo users can neither invite, preview nor join', async () => {
    const anna = await user();
    const demo = await user();
    await db
      .update(users)
      .set({ isDemo: true, demoExpiresAt: new Date(Date.now() + 3600_000) })
      .where(eq(users.id, demo.id));
    const token = await invite(anna);
    for (const res of [
      await demo.agent.post('/api/household/invitations'),
      await demo.agent.post('/api/household/invitations/preview').send({ token }),
      await demo.agent.post('/api/household/invitations/accept').send({ token }),
    ]) {
      expect(res.status).toBe(403);
    }
    expect(
      await db.select().from(householdMembers).where(eq(householdMembers.userId, demo.id)),
    ).toEqual([]);
  });

  it('rate-limits new invitation links per user', async () => {
    const limited = await createTestApp({ household: { invitationsPerHour: 2 } });
    try {
      const { agent } = await signUp(limited.app);
      await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: null });
      await agent.patch('/api/profile').send({ betaFeatures: ['household'] });
      expect((await agent.post('/api/household/invitations')).status).toBe(201);
      expect((await agent.post('/api/household/invitations')).status).toBe(201);
      const third = await agent.post('/api/household/invitations');
      expect(third.status).toBe(429);
      expect(code(third)).toBe('RATE_LIMITED');
    } finally {
      await limited.close();
    }
  });
});

describe('sharing a meal', () => {
  it('sends a suggestion; nothing is written into the receiver’s diary until they save', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await logDinner(anna);
    const res = await share(anna, [bo]);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ shared: 1 });

    expect((await diary(bo)).meals.dinner.entries).toEqual([]);
    const [s] = await incoming(bo);
    expect(s).toMatchObject({ fromFirstName: 'Anna', date: '2026-11-27', meal: 'dinner' });
    expect(s?.items.map((i) => [i.foodName, i.grams, i.unit])).toEqual([
      ['Rugbrød, fuldkorn, industrifremstillet', 90, 'skive'],
      ['Leverpostej', 30, null],
    ]);
    expect(s?.items[0]?.per100g.kcal).toBeGreaterThan(0);
    expect(JSON.stringify(s)).not.toContain(anna.email);
    expect(JSON.stringify(s)).not.toContain(anna.id);
    // The sender does not see it as incoming.
    expect(await incoming(anna)).toEqual([]);
  });

  it('the receiver saves their own portion; nutrition is computed on the server', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await logDinner(anna);
    await share(anna, [bo]);
    const [s] = await incoming(bo);
    const bread = s?.items[0];
    const res = await bo.agent.post(`/api/household/shares/${s?.id}/accept`).send({
      date: '2026-11-28',
      meal: 'lunch',
      items: [{ itemId: bread?.id, grams: 135, unit: 'skive', unitCount: 3, kcal: 1 }],
    });
    expect(res.status).toBe(201);
    const [entry] = EntriesResponse.parse(res.body).entries;
    expect(entry).toMatchObject({
      date: '2026-11-28',
      meal: 'lunch',
      foodId: rugbrod,
      grams: 135,
      unitCount: 3,
    });
    expect(entry?.nutrition.kcal).toBeCloseTo(((bread?.per100g.kcal ?? 0) * 135) / 100, 0);

    // Used up, and the sender's own diary is untouched.
    expect(await incoming(bo)).toEqual([]);
    expect(
      (
        await bo.agent.post(`/api/household/shares/${s?.id}/accept`).send({
          date: '2026-11-28',
          meal: 'lunch',
          items: [{ itemId: bread?.id, grams: 135 }],
        })
      ).status,
    ).toBe(404);
    expect((await diary(anna)).meals.dinner.entries.map((e) => e.grams)).toEqual([90, 30]);
    expect((await diary(anna, '2026-11-28')).totals.kcal).toBe(0);
  });

  it('rejects items that are not part of the suggestion and keeps it pending', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await logDinner(anna);
    await share(anna, [bo]);
    const [s] = await incoming(bo);
    const res = await bo.agent.post(`/api/household/shares/${s?.id}/accept`).send({
      date: '2026-11-27',
      meal: 'dinner',
      items: [{ itemId: '00000000-0000-4000-8000-000000000000', grams: 100 }],
    });
    expect(res.status).toBe(400);
    expect((await incoming(bo)).map((x) => x.id)).toEqual([s?.id]);
  });

  it('only the receiver can accept; only the two parties can delete', async () => {
    const [anna, bo, carl] = (await household('Anna', 'Bo', 'Carl')) as [User, User, User];
    const outsider = await user('Dorte');
    await logDinner(anna);
    await share(anna, [bo]);
    const [s] = await incoming(bo);
    const body = {
      date: '2026-11-27',
      meal: 'dinner',
      items: [{ itemId: s?.items[0]?.id, grams: 50 }],
    };
    for (const u of [anna, carl, outsider]) {
      const res = await u.agent.post(`/api/household/shares/${s?.id}/accept`).send(body);
      expect(res.status).toBe(404);
      expect(await incoming(u)).toEqual([]);
    }
    for (const u of [carl, outsider]) {
      expect((await u.agent.delete(`/api/household/shares/${s?.id}`)).status).toBe(404);
    }
    expect(await incoming(bo)).toHaveLength(1);
    // Nothing landed in the wrong diaries.
    for (const u of [anna, carl, outsider]) {
      expect(
        await db.select().from(diaryEntries).where(eq(diaryEntries.userId, u.id)),
      ).toHaveLength(u === anna ? 2 : 0);
    }
    // The sender may withdraw it; the receiver may decline it.
    expect((await anna.agent.delete(`/api/household/shares/${s?.id}`)).status).toBe(204);
    await share(anna, [bo]);
    const [s2] = await incoming(bo);
    expect((await bo.agent.delete(`/api/household/shares/${s2?.id}`)).status).toBe(204);
    expect(await incoming(bo)).toEqual([]);
    expect((await diary(bo)).totals.kcal).toBe(0);
  });

  it('can only share with members of the same household', async () => {
    const [anna] = (await household('Anna', 'Bo')) as [User, User];
    const [, other] = (await household('Eva', 'Finn')) as [User, User];
    const stranger = await user('Gry');
    await logDinner(anna);
    for (const to of [other, stranger, anna]) {
      const res = await share(anna, [to]);
      expect(res.status).toBe(404);
    }
    expect(await incoming(other)).toEqual([]);
    expect(await incoming(stranger)).toEqual([]);

    // Not in a household at all.
    await logDinner(stranger);
    expect((await share(stranger, [anna])).status).toBe(403);
  });

  it('shares only the sender’s own meal, never someone else’s diary', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await logDinner(bo); // Bo has a dinner, Anna has none
    const res = await share(anna, [bo]);
    expect(res.status).toBe(400);
    expect(code(res)).toBe('EMPTY_MEAL');
    expect(await incoming(bo)).toEqual([]);
  });

  it('suggestions expire', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await logDinner(anna);
    await share(anna, [bo]);
    const [s] = await incoming(bo);
    const [row] = await db
      .select()
      .from(sharedMeals)
      .where(eq(sharedMeals.id, s?.id as string));
    const days = ((row?.expiresAt.getTime() ?? 0) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(2.9);
    expect(days).toBeLessThanOrEqual(3);

    await db
      .update(sharedMeals)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(sharedMeals.id, s?.id as string));
    expect(await incoming(bo)).toEqual([]);
    const res = await bo.agent.post(`/api/household/shares/${s?.id}/accept`).send({
      date: '2026-11-27',
      meal: 'dinner',
      items: [{ itemId: s?.items[0]?.id, grams: 50 }],
    });
    expect(res.status).toBe(404);
    const purged = await purgeExpiredHouseholdData(db);
    expect(purged.expiredSharedMeals).toBeGreaterThanOrEqual(1);
    expect(
      await db
        .select()
        .from(sharedMeals)
        .where(eq(sharedMeals.id, s?.id as string)),
    ).toEqual([]);
  });

  it('requires the beta switch to share', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await anna.agent.patch('/api/profile').send({ betaFeatures: [] });
    await logDinner(anna);
    expect((await share(anna, [bo])).status).toBe(403);
  });
});

describe('leaving', () => {
  it('either side can end the connection; a pair is dissolved with its suggestions', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await logDinner(anna);
    await logDinner(bo);
    await share(anna, [bo]);
    await share(bo, [anna]);
    const before = HouseholdResponse.parse((await anna.agent.get('/api/household')).body);

    // Works even with the beta switch off.
    await bo.agent.patch('/api/profile').send({ betaFeatures: [] });
    expect((await bo.agent.delete('/api/household/membership')).status).toBe(204);

    for (const u of [anna, bo]) {
      expect(HouseholdResponse.parse((await u.agent.get('/api/household')).body).household).toBe(
        null,
      );
      expect(await incoming(u)).toEqual([]);
    }
    expect(
      await db
        .select()
        .from(households)
        .where(eq(households.id, before.household?.id as string)),
    ).toEqual([]);
    expect((await share(anna, [bo])).status).toBe(403);
    expect((await bo.agent.delete('/api/household/membership')).status).toBe(404);
  });

  it('a larger household keeps going without the member who left', async () => {
    const [anna, bo, carl] = (await household('Anna', 'Bo', 'Carl')) as [User, User, User];
    await logDinner(anna);
    await share(anna, [bo, carl]);
    expect((await carl.agent.delete('/api/household/membership')).status).toBe(204);
    const view = HouseholdResponse.parse((await anna.agent.get('/api/household')).body);
    expect(view.household?.members.map((m) => m.firstName)).toEqual(['Anna', 'Bo']);
    expect(await incoming(bo)).toHaveLength(1);
    expect(await incoming(carl)).toEqual([]);
  });

  it('deleting an account removes its membership, links and suggestions', async () => {
    const [anna, bo] = (await household('Anna', 'Bo')) as [User, User];
    await logDinner(anna);
    await share(anna, [bo]);
    await invite(anna);
    expect((await anna.agent.delete('/api/me').send({ confirm: 'SLET' })).status).toBe(204);
    expect(await incoming(bo)).toEqual([]);
    const view = HouseholdResponse.parse((await bo.agent.get('/api/household')).body);
    expect(view.household?.members.map((m) => m.firstName)).toEqual(['Bo']);
    const purged = await purgeExpiredHouseholdData(db);
    expect(purged.emptyHouseholds).toBeGreaterThanOrEqual(1);
    expect(HouseholdResponse.parse((await bo.agent.get('/api/household')).body).household).toBe(
      null,
    );
  });
});

describe('never shown to other members', () => {
  it('the household view has first names and ids only – no emails, no full names', async () => {
    const [anna, bo] = (await household('Anna Jensen', 'Bo Hansen')) as [User, User];
    const text = JSON.stringify((await anna.agent.get('/api/household')).body);
    expect(text).not.toContain(bo.email);
    expect(text).not.toContain('Hansen');
    expect(text).toContain('"firstName":"Bo"');
  });

  it('a name taken from the email is not shown', async () => {
    const anna = await user('Anna');
    const email = `skjult.navn${Date.now()}@example.com`;
    const { agent } = await signUp(app, { name: email.split('@')[0] as string, email });
    await agent.put('/api/profile').send({ kcalTarget: 2000, proteinGTarget: null });
    expect(
      (await agent.post('/api/household/invitations/accept').send({ token: await invite(anna) }))
        .status,
    ).toBe(200);
    const text = JSON.stringify((await anna.agent.get('/api/household')).body);
    expect(text).not.toContain('skjult');
    expect(text).toContain('Mundfuld-bruger');
  });
});
