import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  ApiErrorBody,
  PLACES_MAX,
  ParseResult,
  Place,
  PlacesResponse,
  RecentFoodsResponse,
} from '@mundfuld/shared';
import { diaryEntries } from '../db/schema.js';
import { foodId } from '../../test/foods.js';
import { fakeJpeg } from '../../test/images.js';
import { createTestApp, signUp } from '../../test/test-app.js';
import {
  CANTEEN_INSTRUCTION,
  type FoodParser,
  MULTI_MEAL_INSTRUCTION,
  type ParseMessageInput,
  buildParseMessage,
} from '../services/claude.js';
import type { AppDb } from '../services/food-search.js';

/** Beta "canteen" (TODO 8.8): canteen context on photos, saved places, "Seneste" per place. */

let app: Express;
let db: AppDb;
let close: () => Promise<void>;
let rugbrod: string; // FoodID 1671
let leverpostej: string; // FoodID 1010

const parseCalls: ParseMessageInput[] = [];
const parser: FoodParser = {
  model: 'fake-claude',
  parse: (input) => {
    parseCalls.push(input);
    return Promise.resolve({
      output: { items: [{ name_da: 'rugbrød', grams: 90, confidence: 'medium' }] },
      model: 'fake-claude',
      inputTokens: 1800,
      outputTokens: 40,
    });
  },
};

const localTime = '2026-11-26T12:10';

beforeAll(async () => {
  ({ app, db, close } = await createTestApp({ parser }));
  rugbrod = await foodId(db, '1671');
  leverpostej = await foodId(db, '1010');
}, 60_000);
afterAll(() => close());
beforeEach(() => {
  parseCalls.length = 0;
});

async function newUser(beta: string[] = ['canteen']) {
  const { agent, res } = await signUp(app);
  expect((await agent.patch('/api/profile').send({ betaFeatures: beta })).status).toBe(200);
  return { agent, userId: (res.body as { user: { id: string } }).user.id };
}
const errorOf = (body: unknown) => ApiErrorBody.parse(body).error;

describe('buildParseMessage with canteen', () => {
  const base = {
    localTime,
    meal: 'lunch' as const,
    mealChosenByUser: false,
    image: { mediaType: 'image/jpeg' as const, base64: 'AAAA' },
  };
  const texts = (input: ParseMessageInput) =>
    buildParseMessage(input)
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('\n');

  it('adds the canteen instruction to the user message for photos', () => {
    const text = texts({ ...base, type: 'photo', canteen: true });
    expect(text).toContain(CANTEEN_INSTRUCTION);
    expect(text.indexOf(CANTEEN_INSTRUCTION)).toBeLessThan(text.indexOf('<kontekst>'));
    expect(texts({ ...base, type: 'photo_voice', text: 'og en cola', canteen: true })).toContain(
      CANTEEN_INSTRUCTION,
    );
  });

  it('keeps it out without the flag, and for text even with it', () => {
    expect(texts({ ...base, type: 'photo' })).not.toContain(CANTEEN_INSTRUCTION);
    const { image: _i, ...noImage } = base;
    expect(texts({ ...noImage, type: 'text', text: 'rugbrød', canteen: true })).not.toContain(
      CANTEEN_INSTRUCTION,
    );
  });

  it('combines with multiMeal', () => {
    const text = texts({ ...base, type: 'photo', canteen: true, multiMeal: true });
    expect(text).toContain(CANTEEN_INSTRUCTION);
    expect(text).toContain(MULTI_MEAL_INSTRUCTION);
  });
});

describe('POST /api/log/parse with canteen=true', () => {
  it('passes canteen to Claude for a photo when the switch is on', async () => {
    const { agent } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('canteen', 'true')
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(res.status).toBe(200);
    ParseResult.parse(res.body);
    expect(parseCalls).toHaveLength(1);
    expect(parseCalls[0]).toMatchObject({ type: 'photo', canteen: true });
  });

  it('ignores the toggle without the beta switch', async () => {
    const { agent } = await newUser([]);
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('canteen', 'true')
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(res.status).toBe(200);
    expect(parseCalls[0]?.canteen).toBeUndefined();
  });

  it('ignores it without a photo and when "false"', async () => {
    const { agent } = await newUser();
    const text = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('text', 'to rugbrød')
      .field('canteen', 'true');
    expect(text.status).toBe(200);
    const off = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('canteen', 'false')
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(off.status).toBe(200);
    expect(parseCalls.map((c) => c.canteen)).toEqual([undefined, undefined]);
  });

  it('rejects other values', async () => {
    const { agent } = await newUser();
    const res = await agent
      .post('/api/log/parse')
      .field('localTime', localTime)
      .field('canteen', 'ja')
      .attach('image', fakeJpeg(), 'b.jpg');
    expect(res.status).toBe(400);
    expect(parseCalls).toHaveLength(0);
  });
});

describe('/api/places', () => {
  it('requires a session', async () => {
    expect((await request(app).get('/api/places')).status).toBe(401);
    expect((await request(app).post('/api/places').send({ name: 'Kantinen' })).status).toBe(401);
  });

  it('needs the beta switch to create or delete', async () => {
    const { agent } = await newUser([]);
    const res = await agent.post('/api/places').send({ name: 'Kantinen' });
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN');
    expect(PlacesResponse.parse((await agent.get('/api/places')).body).places).toEqual([]);
  });

  it('creates, dedupes by name (case-insensitive), lists and deletes', async () => {
    const { agent } = await newUser();
    const made = await agent.post('/api/places').send({ name: '  Kantinen på 3. sal ' });
    expect(made.status).toBe(201);
    const place = Place.parse(made.body);
    expect(place).toEqual({ id: place.id, name: 'Kantinen på 3. sal', lastUsedAt: null });

    const again = await agent.post('/api/places').send({ name: 'kantinen PÅ 3. sal' });
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(place.id);

    expect((await agent.post('/api/places').send({ name: '' })).status).toBe(400);
    expect((await agent.post('/api/places').send({ name: 'x'.repeat(61) })).status).toBe(400);

    const list = PlacesResponse.parse((await agent.get('/api/places')).body).places;
    expect(list.map((p) => p.name)).toEqual(['Kantinen på 3. sal']);

    expect((await agent.delete(`/api/places/${place.id}`)).status).toBe(204);
    expect((await agent.delete(`/api/places/${place.id}`)).status).toBe(404);
    expect((await agent.delete('/api/places/ikke-et-id')).status).toBe(404);
  });

  it('never shows or deletes another user’s place', async () => {
    const a = await newUser();
    const b = await newUser();
    const place = Place.parse((await a.agent.post('/api/places').send({ name: 'A' })).body);
    expect(PlacesResponse.parse((await b.agent.get('/api/places')).body).places).toEqual([]);
    expect((await b.agent.delete(`/api/places/${place.id}`)).status).toBe(404);
    const saved = await b.agent.post('/api/diary/entries').send({
      date: '2026-11-26',
      meal: 'lunch',
      placeId: place.id,
      items: [{ foodId: rugbrod, grams: 45, logSource: 'photo' }],
    });
    expect(saved.status).toBe(404);
  });

  it(`stops at ${PLACES_MAX} places`, async () => {
    const { agent } = await newUser();
    for (let i = 0; i < PLACES_MAX; i++) {
      expect((await agent.post('/api/places').send({ name: `Sted ${i}` })).status).toBe(201);
    }
    const res = await agent.post('/api/places').send({ name: 'Et til' });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('TOO_MANY');
    // 21 requests (each checks the beta switch).
  }, 30_000);
});

describe('"Seneste" per place', () => {
  it('lists the foods logged at the place first and marks the place as used', async () => {
    const { agent } = await newUser();
    const place = Place.parse((await agent.post('/api/places').send({ name: 'Kantinen' })).body);
    // Rugbrød at the canteen first, leverpostej at home afterwards (so it is the newest).
    const atPlace = await agent.post('/api/diary/entries').send({
      date: '2026-11-26',
      meal: 'lunch',
      placeId: place.id,
      items: [{ foodId: rugbrod, grams: 45, logSource: 'photo' }],
    });
    expect(atPlace.status).toBe(201);
    const home = await agent.post('/api/diary/entries').send({
      date: '2026-11-26',
      meal: 'dinner',
      items: [{ foodId: leverpostej, grams: 30, logSource: 'search' }],
    });
    expect(home.status).toBe(201);

    const plain = RecentFoodsResponse.parse((await agent.get('/api/foods/recent')).body);
    expect(plain.items.map((i) => i.id)).toEqual([leverpostej, rugbrod]);
    expect(plain.fromPlace).toBe(0);

    const there = RecentFoodsResponse.parse(
      (await agent.get('/api/foods/recent').query({ placeId: place.id })).body,
    );
    expect(there.items.map((i) => i.id)).toEqual([rugbrod, leverpostej]);
    expect(there.fromPlace).toBe(1);

    // A bad id is ignored (the plain list).
    const bad = RecentFoodsResponse.parse(
      (await agent.get('/api/foods/recent').query({ placeId: 'x' })).body,
    );
    expect(bad.items.map((i) => i.id)).toEqual([leverpostej, rugbrod]);

    const [listed] = PlacesResponse.parse((await agent.get('/api/places')).body).places;
    expect(listed?.lastUsedAt).not.toBeNull();
  });

  it('keeps the entries when the place is deleted', async () => {
    const { agent, userId } = await newUser();
    const place = Place.parse((await agent.post('/api/places').send({ name: 'Buffet' })).body);
    await agent.post('/api/diary/entries').send({
      date: '2026-11-26',
      meal: 'lunch',
      placeId: place.id,
      items: [{ foodId: rugbrod, grams: 45, logSource: 'photo' }],
    });
    expect((await agent.delete(`/api/places/${place.id}`)).status).toBe(204);
    const rows = await db.select().from(diaryEntries).where(eq(diaryEntries.userId, userId));
    expect(rows.map((r) => r.placeId)).toEqual([null]);
  });
});
