import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { normalizeBarcode } from '@mundfuld/shared';
import { TEST_OFF_USER_AGENT, fixtureFetch, fixtureOffClient, offFixture } from '../../test/off.js';
import {
  OffError,
  TokenBucket,
  createOffClient,
  mapOffProduct,
  offClientFromEnv,
  parseGrams,
  sanitizeSearch,
} from './off.js';

const product = (code: string) => offFixture(code)!['product'] as Record<string, unknown>;

describe('mapOffProduct', () => {
  it('maps the Arla skyr fixture (section 3); missing fibre stays null', () => {
    expect(mapOffProduct(product('4016241030603'))).toEqual({
      code: '4016241030603',
      name: 'Skyr Natur',
      brand: 'Arla',
      quantity: '450 g',
      countries: 'Germany',
      per100g: { kcal: 60, protein: 10, carbs: 4, fat: 0.2, fiber: null, sugar: 4, salt: 0.14 },
      servingGrams: null,
      packageGrams: 450,
    });
  });

  it('parses "400g" without a space (Thise fixture)', () => {
    const p = mapOffProduct(product('5701975303701'))!;
    expect(p.packageGrams).toBe(400);
    expect(p.per100g).toMatchObject({ kcal: 60, protein: 11, carbs: 3.5, salt: 0.15 });
  });

  it('prefers product_name_da and OFF quantity/serving numbers in grams', () => {
    const p = mapOffProduct({
      ...product('4016241030603'),
      product_name_da: 'Skyr naturel',
      product_quantity: 450,
      product_quantity_unit: 'g',
      serving_quantity: 150,
      serving_size: '150 g',
    })!;
    expect(p.name).toBe('Skyr naturel');
    expect(p.servingGrams).toBe(150);
    expect(p.packageGrams).toBe(450);
  });

  it('does not turn millilitres into grams', () => {
    const p = mapOffProduct({
      code: '5701975303701',
      quantity: '1 l',
      serving_quantity: 250,
      serving_quantity_unit: 'ml',
    })!;
    expect(p.packageGrams).toBeNull();
    expect(p.servingGrams).toBeNull();
  });

  it('falls back to kJ / 4.184 only when kcal is missing, and leaves missing core values null', () => {
    const p = mapOffProduct({ code: '5701975303701', nutriments: { 'energy-kj_100g': 418.4 } })!;
    expect(p.per100g.kcal).toBe(100);
    expect(p.per100g.protein).toBeNull();
    expect(p.name).toBe('Ukendt vare 5701975303701');
  });

  it('joins Search-a-licious brand tags and rounds float32 noise', () => {
    const p = mapOffProduct({
      code: '5710328002871',
      brands: ['xx:løgismose'],
      nutriments: { fat_100g: 0.10000000149011612 },
    })!;
    expect(p.brand).toBe('løgismose');
    expect(p.per100g.fat).toBe(0.1);
  });

  it('rejects a product without a barcode', () => {
    expect(mapOffProduct({ product_name: 'x' })).toBeNull();
  });
});

describe('parseGrams', () => {
  it('reads simple gram/kilo amounts only', () => {
    expect(parseGrams('450 g')).toBe(450);
    expect(parseGrams('400g')).toBe(400);
    expect(parseGrams('0,5 kg')).toBe(500);
    expect(parseGrams('4 x 125 g')).toBeNull();
    expect(parseGrams('1 l')).toBeNull();
    expect(parseGrams(null)).toBeNull();
  });
});

describe('createOffClient.lookup', () => {
  it('calls the v2 product endpoint with fields, User-Agent and basic auth on staging', async () => {
    const { client, calls } = fixtureOffClient();
    const r = await client.lookup('4016241030603');
    expect(r.status).toBe('found');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(
      /^https:\/\/world\.openfoodfacts\.net\/api\/v2\/product\/4016241030603\.json\?fields=code,product_name,product_name_da,brands,quantity,/,
    );
    expect(calls[0]!.headers['User-Agent']).toBe(TEST_OFF_USER_AGENT);
    expect(calls[0]!.headers['Authorization']).toBe(`Basic ${btoa('off:off')}`);
  });

  it('sends no basic auth to production', async () => {
    const { fetch, calls } = fixtureFetch();
    const client = createOffClient({
      baseUrl: 'https://world.openfoodfacts.org',
      userAgent: 'x',
      fetch,
    });
    await client.lookup('4016241030603');
    expect(calls[0]!.headers['Authorization']).toBeUndefined();
  });

  it('treats HTTP 404 and status 0 as not found', async () => {
    const { client } = fixtureOffClient({
      override: (code) =>
        code === '5701975303701' ? { status: 200, body: { status: 0 } } : undefined,
    });
    expect(await client.lookup('0000000000000')).toEqual({ status: 'not_found' });
    expect(await client.lookup('5701975303701')).toEqual({ status: 'not_found' });
  });

  it('turns 429/503 into OFF_BUSY and pauses further calls (no retry storm)', async () => {
    let t = 0;
    const { client, calls } = fixtureOffClient({ override: () => ({ status: 429 }), now: () => t });
    await expect(client.lookup('4016241030603')).rejects.toMatchObject({ code: 'OFF_BUSY' });
    await expect(client.lookup('4016241030603')).rejects.toMatchObject({ code: 'OFF_BUSY' });
    expect(calls).toHaveLength(1);
    t = 61_000;
    await expect(client.lookup('4016241030603')).rejects.toBeInstanceOf(OffError);
    expect(calls).toHaveLength(2);
  });

  it('treats 503 like 429', async () => {
    const { client } = fixtureOffClient({ override: () => ({ status: 503 }) });
    await expect(client.lookup('4016241030603')).rejects.toMatchObject({
      code: 'OFF_BUSY',
      message: 'Prøv igen om et øjeblik.',
    });
  });

  it('stops at the per-minute bucket without calling OFF', async () => {
    const { client, calls } = fixtureOffClient({ lookupsPerMin: 2, now: () => 0 });
    await client.lookup('4016241030603');
    await client.lookup('4016241030603');
    await expect(client.lookup('4016241030603')).rejects.toMatchObject({ code: 'OFF_BUSY' });
    expect(calls).toHaveLength(2);
  });

  it('maps network errors and 500s to OFF_UNAVAILABLE', async () => {
    const down = fixtureOffClient({ override: () => 'network-error' }).client;
    await expect(down.lookup('4016241030603')).rejects.toMatchObject({ code: 'OFF_UNAVAILABLE' });
    const broken = fixtureOffClient({ override: () => ({ status: 500 }) }).client;
    await expect(broken.lookup('4016241030603')).rejects.toMatchObject({ code: 'OFF_UNAVAILABLE' });
  });

  it('times out', async () => {
    vi.useFakeTimers();
    try {
      const fetch = ((_: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        )) as typeof globalThis.fetch;
      const client = createOffClient({
        baseUrl: 'https://world.openfoodfacts.org',
        userAgent: 'x',
        fetch,
        timeoutMs: 50,
      });
      const p = client.lookup('4016241030603');
      const assertion = expect(p).rejects.toMatchObject({ code: 'OFF_UNAVAILABLE' });
      await vi.advanceTimersByTimeAsync(100);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('createOffClient.search', () => {
  it('uses Search-a-licious with a Denmark filter and sanitised words', async () => {
    const { client, calls } = fixtureOffClient({ searchHits: [product('5701975303701')] });
    const items = await client.search('skyr" OR countries:(fr)');
    expect(items.map((i) => i.name)).toEqual(['Bio-Skyr natur']);
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe('https://search.openfoodfacts.org/search');
    expect(url.searchParams.get('q')).toBe('skyr OR countries fr countries:"en:denmark"');
    expect(url.searchParams.getAll('langs')).toEqual(['da', 'en']);
    expect(calls[0]!.headers['Authorization']).toBeUndefined();
  });

  it('skips hits without a name or barcode', async () => {
    const { client } = fixtureOffClient({
      searchHits: [{ code: '5701975303701' }, { product_name: 'x' }],
    });
    expect(await client.search('skyr')).toEqual([]);
  });
});

describe('sanitizeSearch', () => {
  it('keeps letters (æøå), digits, spaces, % and -', () => {
    expect(sanitizeSearch('  rød   pølse 10% *"')).toBe('rød pølse 10%');
  });
});

describe('TokenBucket', () => {
  it('refills continuously', () => {
    let t = 0;
    const b = new TokenBucket(12, () => t);
    for (let i = 0; i < 12; i++) expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(false);
    t = 5_000; // 12/min = one token per 5 s
    expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(false);
  });
});

describe('fixtures from the barcode photos (test/fixtures/off)', () => {
  const dir = fileURLToPath(new URL('../../test/fixtures/off/', import.meta.url));
  const codes = readdirSync(dir)
    .filter((f) => /^\d+\.json$/.test(f))
    .map((f) => f.replace('.json', ''));

  it('has the photo fixtures next to the three from section 3', () => {
    expect(codes).toEqual(
      expect.arrayContaining(['4016241030603', '5701975303701', '0000000000000']),
    );
    expect(codes.length).toBeGreaterThan(3);
  });

  it.each(codes.filter((c) => offFixture(c)!['status'] === 1))(
    '%s maps without inventing values',
    (code) => {
      const raw = product(code);
      const n = (raw['nutriments'] ?? {}) as Record<string, number | undefined>;
      const p = mapOffProduct(raw)!;
      expect(p.code).toBe(code);
      expect(normalizeBarcode(code)).toBe(code);
      const expectNum = (v: number | null, src: number | undefined) =>
        src === undefined ? expect(v).toBeNull() : expect(v).toBeCloseTo(src, 3);
      if (n['energy-kcal_100g'] !== undefined) expectNum(p.per100g.kcal, n['energy-kcal_100g']);
      expectNum(p.per100g.protein, n['proteins_100g']);
      expectNum(p.per100g.carbs, n['carbohydrates_100g']);
      expectNum(p.per100g.fat, n['fat_100g']);
      expectNum(p.per100g.fiber, n['fiber_100g']);
      expectNum(p.per100g.sugar, n['sugars_100g']);
      expectNum(p.per100g.salt, n['salt_100g']);
      if (raw['product_quantity_unit'] === 'ml') expect(p.packageGrams).toBeNull();
      if (raw['serving_quantity_unit'] === 'ml') expect(p.servingGrams).toBeNull();
    },
  );

  it('reads serving and pack sizes in grams from real products', () => {
    // Kærgården (5760466904919): "200 g", serving "10 g"
    expect(mapOffProduct(product('5760466904919'))).toMatchObject({
      packageGrams: 200,
      servingGrams: 10,
    });
    // Matilde kakao (5704062370846): "1l", serving "100 ml" → no gram units
    expect(mapOffProduct(product('5704062370846'))).toMatchObject({
      packageGrams: null,
      servingGrams: null,
    });
  });
});

describe('offClientFromEnv', () => {
  it('fails with OFF_UNAVAILABLE when not configured', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = offClientFromEnv({});
    await expect(client.lookup('4016241030603')).rejects.toMatchObject({ code: 'OFF_UNAVAILABLE' });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
