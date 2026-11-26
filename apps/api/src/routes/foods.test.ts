import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorBody, FoodSearchResponse } from '@mundfuld/shared';
import { createTestApp, signUp } from '../../test/test-app.js';

let agent: Awaited<ReturnType<typeof signUp>>['agent'];
let close: () => Promise<void>;

beforeAll(async () => {
  const t = await createTestApp();
  close = t.close;
  ({ agent } = await signUp(t.app));
}, 60_000);

afterAll(async () => {
  await close();
});

async function search(q: string, limit?: number) {
  return agent.get('/api/foods/search').query(limit ? { q, limit } : { q });
}

async function names(q: string) {
  const res = await search(q);
  expect(res.status).toBe(200);
  return FoodSearchResponse.parse(res.body).items.map((i) => i.name);
}

describe('GET /api/foods/search', () => {
  it('finds both liver pâtés for "leverpostej", plain one first', async () => {
    const result = await names('leverpostej');
    expect(result.slice(0, 2)).toEqual(['Leverpostej', 'Leverpostej, fedtreduceret']);
  });

  it('is case- and accent-insensitive and tolerates a typo', async () => {
    expect((await names('LEVERPOSTEJ'))[0]).toBe('Leverpostej');
    expect((await names('leverpostje'))[0]).toBe('Leverpostej');
    expect((await names('rugbrod'))[0]).toBe('Rugbrød, fuldkorn, industrifremstillet');
  });

  it('puts the hand-picked default first for an everyday word', async () => {
    const result = await names('rugbrød');
    expect(result[0]).toBe('Rugbrød, fuldkorn, industrifremstillet');
    expect(result).toContain('Rugbrød, lyst');
    expect((await names('æg'))[0]).toBe('Æg, høne, skrabehøns, rå');
    expect((await names('mælk'))[0]).toBe('Letmælk, konventionel (ikke-økologisk)');
  });

  it('returns source, score and nutrition from the database unchanged', async () => {
    const res = await search('skyr');
    const [first] = FoodSearchResponse.parse(res.body).items;
    expect(first).toMatchObject({ name: 'Skyr, 0.2 % fedt', source: 'fcdb' });
    expect(first?.score).toBeGreaterThan(0.5);
    expect(first?.per100g.kcal).toBeTypeOf('number');
  });

  it('returns an empty list when nothing matches', async () => {
    expect(await names('xyzxyz')).toEqual([]);
  });

  it('respects limit', async () => {
    const res = await search('rugbrød', 1);
    expect(FoodSearchResponse.parse(res.body).items).toHaveLength(1);
  });

  it('rejects an empty query with a Danish message', async () => {
    const res = await search('  ');
    expect(res.status).toBe(400);
    expect(ApiErrorBody.parse(res.body).error.message).toMatch(/søge/);
  });
});
