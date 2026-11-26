import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type OffClient, createOffClient } from '../src/services/off.js';

export const TEST_OFF_BASE_URL = 'https://world.openfoodfacts.net';
export const TEST_OFF_USER_AGENT = 'Mundfuld-test/0 (test@example.invalid)';

/** A saved OFF v2 response from apps/api/test/fixtures/off/<code>.json, or null. */
export function offFixture(code: string): Record<string, unknown> | null {
  const url = new URL(`./fixtures/off/${code}.json`, import.meta.url);
  const path = fileURLToPath(url);
  return existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>)
    : null;
}

export type FakeOffResponse = { status: number; body?: unknown } | 'network-error';

/**
 * Fake fetch for OFF: product URLs are answered from the fixtures (404 for status 0 or no file),
 * search URLs from `searchHits`. `override` can answer any code differently (429, 503, …).
 * Never touches the network.
 */
export function fixtureFetch(
  opts: {
    override?: (code: string) => FakeOffResponse | undefined;
    searchHits?: unknown[] | FakeOffResponse;
  } = {},
) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    const answer = (r: FakeOffResponse) => {
      if (r === 'network-error') throw new TypeError('fetch failed');
      return json(r.status, r.body ?? {});
    };

    if (url.includes('/search?')) {
      const hits = opts.searchHits ?? [];
      if (!Array.isArray(hits)) return answer(hits);
      return json(200, { hits, count: hits.length, page: 1, page_size: 20, page_count: 1 });
    }
    const code = /\/api\/v2\/product\/(\d+)\.json/.exec(url)?.[1] ?? '';
    const custom = opts.override?.(code);
    if (custom) return answer(custom);
    const body = offFixture(code);
    if (!body || body['status'] === 0) {
      return json(404, body ?? { code, status: 0, status_verbose: 'product not found' });
    }
    return json(200, body);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

export function fixtureOffClient(
  opts: Parameters<typeof fixtureFetch>[0] & { lookupsPerMin?: number; now?: () => number } = {},
): { client: OffClient; calls: ReturnType<typeof fixtureFetch>['calls'] } {
  const { fetch, calls } = fixtureFetch(opts);
  const client = createOffClient({
    baseUrl: TEST_OFF_BASE_URL,
    userAgent: TEST_OFF_USER_AGENT,
    fetch,
    lookupsPerMin: opts.lookupsPerMin ?? 1000,
    searchesPerMin: 1000,
    ...(opts.now ? { now: opts.now } : {}),
  });
  return { client, calls };
}
