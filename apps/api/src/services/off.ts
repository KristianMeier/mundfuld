import type { Per100g } from '@mundfuld/shared';

/**
 * Open Food Facts client (data/info-about-FCDB-and-OFF.md, section 2; verified 2026-11-26 against
 * https://openfoodfacts.github.io/openfoodfacts-server/api/ and search.openfoodfacts.org/openapi.json):
 *  - product: GET {OFF_BASE_URL}/api/v2/product/{code}.json?fields=…  (not found: 404 and/or status 0)
 *  - text search: Search-a-licious GET {OFF_SEARCH_URL}/search?q=…  (the v2 server API has no
 *    full-text search; OFF points to Search-a-licious)
 * User-Agent from env on every call (never hardcoded, never logged). Basic auth off:off only for
 * the staging server (openfoodfacts.net). No retries: 429/503 → OFF_BUSY, plus a short cool-down.
 */

/** Fields we ask for; the fixtures in apps/api/test/fixtures/off are trimmed to these. */
export const OFF_PRODUCT_FIELDS = [
  'code',
  'product_name',
  'product_name_da',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'countries',
  'nutriments',
] as const;

/** Nutriment keys we read (per 100 g). energy-kj_100g is only a fallback when kcal is missing. */
export const OFF_NUTRIMENT_KEYS = [
  'energy-kcal_100g',
  'energy-kj_100g',
  'proteins_100g',
  'carbohydrates_100g',
  'fat_100g',
  'fiber_100g',
  'sugars_100g',
  'salt_100g',
] as const;

export type OffProduct = {
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  countries: string | null;
  per100g: Per100g;
  /** One serving in grams (only when OFF gives it in g). */
  servingGrams: number | null;
  /** Whole pack in grams (only when OFF gives it in g). */
  packageGrams: number | null;
};

export type OffLookup = { status: 'found'; product: OffProduct } | { status: 'not_found' };

export class OffError extends Error {
  constructor(
    readonly code: 'OFF_BUSY' | 'OFF_UNAVAILABLE',
    message: string,
  ) {
    super(message);
  }
}

export const OFF_BUSY_MESSAGE = 'Prøv igen om et øjeblik.';
export const OFF_UNAVAILABLE_MESSAGE =
  'Open Food Facts svarer ikke lige nu. Prøv igen, eller søg manuelt.';

export type OffClient = {
  lookup(code: string): Promise<OffLookup>;
  /** Text search (Danish products). Only on an explicit button press, never live. */
  search(query: string, limit?: number): Promise<OffProduct[]>;
};

/** Classic token bucket: `perMinute` tokens, refilled continuously. In memory, per instance. */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly perMinute: number,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = perMinute;
    this.last = now();
  }

  tryTake(): boolean {
    const t = this.now();
    this.tokens = Math.min(
      this.perMinute,
      this.tokens + ((t - this.last) * this.perMinute) / 60_000,
    );
    this.last = t;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

type Fetch = typeof globalThis.fetch;

export type OffClientOptions = {
  /** e.g. https://world.openfoodfacts.net (staging) or https://world.openfoodfacts.org */
  baseUrl: string;
  /** Search-a-licious, default https://search.openfoodfacts.org */
  searchUrl?: string;
  /** "AppName/Version (ContactEmail)" from env OFF_USER_AGENT. */
  userAgent: string;
  fetch?: Fetch;
  timeoutMs?: number;
  lookupsPerMin?: number;
  searchesPerMin?: number;
  /** After a 429/503 from OFF, don't call it again for this long (per instance). */
  coolDownMs?: number;
  now?: () => number;
};

export const DEFAULT_LOOKUPS_PER_MIN = 12;
export const DEFAULT_SEARCHES_PER_MIN = 8;
export const DEFAULT_SEARCH_URL = 'https://search.openfoodfacts.org';

/** OFF numbers are JSON numbers, but some products carry numeric strings. */
function num(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) return Number(value);
  return null;
}

/** Search-a-licious stores floats as float32 (0.10000000149…); 4 decimals is plenty. */
function round(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10_000) / 10_000;
}

function text(value: unknown): string | null {
  if (typeof value === 'string') {
    const t = value.trim();
    return t ? t : null;
  }
  // Search-a-licious returns brands as an array of tags ("xx:løgismose").
  if (Array.isArray(value)) {
    const parts = value
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.replace(/^[a-z]{2}:/, '').trim())
      .filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  }
  return null;
}

/** "450 g", "400g", "1 kg", "0,5 kg" → grams; multipacks and ml → null (no density guess). */
export function parseGrams(quantity: string | null): number | null {
  if (!quantity) return null;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(g|gr|kg)\.?\s*$/i.exec(quantity);
  if (!m) return null;
  const value = Number(m[1]!.replace(',', '.'));
  const grams = m[2]!.toLowerCase() === 'kg' ? value * 1000 : value;
  return grams > 0 ? grams : null;
}

function gramsOf(quantity: unknown, unit: unknown, fallback: string | null): number | null {
  const q = num(quantity);
  const u = typeof unit === 'string' ? unit.trim().toLowerCase() : null;
  const grams = q !== null && q > 0 && (u === 'g' || u === null) ? q : parseGrams(fallback);
  return grams !== null && grams <= 5000 ? round(grams) : null;
}

/**
 * Maps an OFF product object (v2 `product` or a Search-a-licious hit) to our shape.
 * Missing values stay null – never invented. Returns null without a usable barcode.
 */
export function mapOffProduct(raw: Record<string, unknown>, code?: string): OffProduct | null {
  const barcode = text(raw['code']) ?? code ?? null;
  if (!barcode || !/^\d{8,14}$/.test(barcode)) return null;
  const n = (raw['nutriments'] ?? {}) as Record<string, unknown>;
  const kj = num(n['energy-kj_100g']);
  const kcal = num(n['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184);
  const quantity = text(raw['quantity']);
  return {
    code: barcode,
    name: text(raw['product_name_da']) ?? text(raw['product_name']) ?? `Ukendt vare ${barcode}`,
    brand: text(raw['brands']),
    quantity,
    countries: text(raw['countries']),
    per100g: {
      kcal: round(kcal),
      protein: round(num(n['proteins_100g'])),
      carbs: round(num(n['carbohydrates_100g'])),
      fat: round(num(n['fat_100g'])),
      fiber: round(num(n['fiber_100g'])),
      sugar: round(num(n['sugars_100g'])),
      salt: round(num(n['salt_100g'])),
    },
    servingGrams: gramsOf(
      raw['serving_quantity'],
      raw['serving_quantity_unit'],
      text(raw['serving_size']),
    ),
    packageGrams: gramsOf(raw['product_quantity'], raw['product_quantity_unit'], quantity),
  };
}

/** Keeps only the characters a food name needs, so user input can't become query syntax. */
export function sanitizeSearch(query: string): string {
  return query
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s%-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createOffClient(opts: OffClientOptions): OffClient {
  const fetchImpl = opts.fetch ?? globalThis.fetch;
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? 8_000;
  const coolDownMs = opts.coolDownMs ?? 60_000;
  const baseUrl = opts.baseUrl.replace(/\/+$/, '');
  const searchUrl = (opts.searchUrl ?? DEFAULT_SEARCH_URL).replace(/\/+$/, '');
  // Product lookups (world.*) and search (search.*) are separate OFF services with separate limits.
  type Lane = { bucket: TokenBucket; busyUntil: number };
  const lookups: Lane = {
    bucket: new TokenBucket(opts.lookupsPerMin ?? DEFAULT_LOOKUPS_PER_MIN, now),
    busyUntil: 0,
  };
  const searches: Lane = {
    bucket: new TokenBucket(opts.searchesPerMin ?? DEFAULT_SEARCHES_PER_MIN, now),
    busyUntil: 0,
  };

  function headers(url: string): Record<string, string> {
    const h: Record<string, string> = { 'User-Agent': opts.userAgent, Accept: 'application/json' };
    if (new URL(url).hostname.endsWith('openfoodfacts.net')) {
      h['Authorization'] = `Basic ${Buffer.from('off:off').toString('base64')}`;
    }
    return h;
  }

  async function get(url: string, lane: Lane): Promise<Response> {
    if (now() < lane.busyUntil || !lane.bucket.tryTake())
      throw new OffError('OFF_BUSY', OFF_BUSY_MESSAGE);
    let res: Response;
    try {
      res = await fetchImpl(url, { headers: headers(url), signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new OffError('OFF_UNAVAILABLE', OFF_UNAVAILABLE_MESSAGE);
    }
    if (res.status === 429 || res.status === 503) {
      lane.busyUntil = now() + coolDownMs;
      // No user data here; the URL only carries a barcode or the search words.
      console.warn(`Open Food Facts answered ${res.status}; pausing calls for ${coolDownMs} ms`);
      throw new OffError('OFF_BUSY', OFF_BUSY_MESSAGE);
    }
    return res;
  }

  async function json(res: Response): Promise<Record<string, unknown>> {
    try {
      const body: unknown = await res.json();
      if (typeof body === 'object' && body !== null) return body as Record<string, unknown>;
    } catch {
      // fall through
    }
    throw new OffError('OFF_UNAVAILABLE', OFF_UNAVAILABLE_MESSAGE);
  }

  return {
    async lookup(code) {
      const url = `${baseUrl}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_PRODUCT_FIELDS.join(',')}`;
      const res = await get(url, lookups);
      if (res.status === 404) return { status: 'not_found' };
      if (!res.ok) throw new OffError('OFF_UNAVAILABLE', OFF_UNAVAILABLE_MESSAGE);
      const body = await json(res);
      const product = body['product'];
      if (body['status'] === 0 || typeof product !== 'object' || product === null) {
        return { status: 'not_found' };
      }
      const mapped = mapOffProduct(product as Record<string, unknown>, code);
      return mapped ? { status: 'found', product: mapped } : { status: 'not_found' };
    },

    async search(query, limit = 20) {
      const q = sanitizeSearch(query);
      if (!q) return [];
      const params = new URLSearchParams({
        // Danish products only: our users shop in Denmark, and it keeps the cache small.
        q: `${q} countries:"en:denmark"`,
        page_size: String(limit),
        fields: OFF_PRODUCT_FIELDS.join(','),
      });
      params.append('langs', 'da');
      params.append('langs', 'en');
      const res = await get(`${searchUrl}/search?${params.toString()}`, searches);
      if (!res.ok) throw new OffError('OFF_UNAVAILABLE', OFF_UNAVAILABLE_MESSAGE);
      const hits = (await json(res))['hits'];
      if (!Array.isArray(hits)) return [];
      return hits
        .filter((h): h is Record<string, unknown> => typeof h === 'object' && h !== null)
        .map((h) => mapOffProduct(h))
        .filter((p): p is OffProduct => p !== null && !p.name.startsWith('Ukendt vare'));
    },
  };
}

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Client from env. Missing OFF_USER_AGENT/OFF_BASE_URL → every call fails with OFF_UNAVAILABLE. */
export function offClientFromEnv(env: NodeJS.ProcessEnv = process.env): OffClient {
  const userAgent = env['OFF_USER_AGENT']?.trim();
  const baseUrl = env['OFF_BASE_URL']?.trim();
  if (!userAgent || !baseUrl) {
    const fail = (): never => {
      console.error('Open Food Facts is not configured (OFF_USER_AGENT / OFF_BASE_URL missing)');
      throw new OffError('OFF_UNAVAILABLE', OFF_UNAVAILABLE_MESSAGE);
    };
    return { lookup: async () => fail(), search: async () => fail() };
  }
  return createOffClient({
    baseUrl,
    userAgent,
    ...(env['OFF_SEARCH_URL']?.trim() ? { searchUrl: env['OFF_SEARCH_URL'].trim() } : {}),
    lookupsPerMin: positiveInt(env['OFF_LOOKUPS_PER_MIN'], DEFAULT_LOOKUPS_PER_MIN),
    searchesPerMin: positiveInt(env['OFF_SEARCHES_PER_MIN'], DEFAULT_SEARCHES_PER_MIN),
  });
}
