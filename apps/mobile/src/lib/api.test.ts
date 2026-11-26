import type { DiaryDay, ParseResult } from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { ApiError, createApiClient } from './api';

const emptyMeal = { entries: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 } };
const day: DiaryDay = {
  date: '2026-11-27',
  targets: { kcal: 2000, protein: null },
  totals: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  meals: { breakfast: emptyMeal, lunch: emptyMeal, dinner: emptyMeal, snack: emptyMeal },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function setup(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const onUnauthorized = jest.fn();
  const api = createApiClient({
    baseUrl: 'https://www.mundfuld.app',
    getCookie: () => 'better-auth.session_token=abc',
    onUnauthorized,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return respond(url, init);
    }) as unknown as typeof fetch,
  });
  return { api, calls, onUnauthorized };
}

describe('createApiClient', () => {
  it('sends the session cookie by hand with credentials omitted and validates the diary', async () => {
    const { api, calls } = setup(() => jsonResponse(200, day));
    await expect(api.getDiary('2026-11-27')).resolves.toEqual(day);
    expect(calls[0]?.url).toBe('https://www.mundfuld.app/api/diary?date=2026-11-27');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers['Cookie']).toBe('better-auth.session_token=abc');
    expect(calls[0]?.init.credentials).toBe('omit');
    expect(calls[0]?.init.method).toBe('GET');
  });

  it('posts the parse request as JSON and returns the ParseResult', async () => {
    const result: ParseResult = { aiRequestId: 'r1', items: [], skipped: [] };
    const { api, calls } = setup(() => jsonResponse(200, result));
    await expect(
      api.parseText({ text: 'to rugbrød', localTime: '2026-11-27T08:15' }),
    ).resolves.toEqual(result);
    expect(calls[0]?.url).toBe('https://www.mundfuld.app/api/log/parse');
    expect(calls[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      text: 'to rugbrød',
      localTime: '2026-11-27T08:15',
    });
    expect((calls[0]?.init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json',
    );
  });

  it('rejects a response that does not match the shared schema', async () => {
    const { api } = setup(() => jsonResponse(200, { date: '2026-11-27' }));
    await expect(api.getDiary('2026-11-27')).rejects.toThrow();
  });

  it('signs out locally on 401 and shows a Danish message', async () => {
    const { api, onUnauthorized } = setup(() =>
      jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Log ind' } }),
    );
    const err = await api.getDiary('2026-11-27').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('UNAUTHORIZED');
    expect((err as ApiError).message).toBe(da.common.sessionExpired);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('passes on the server error message and code', async () => {
    const { api } = setup(() =>
      jsonResponse(409, { error: { code: 'ALREADY_SAVED', message: 'Allerede gemt.' } }),
    );
    await expect(
      api.saveEntries({
        date: '2026-11-27',
        meal: 'lunch',
        items: [{ foodId: '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d', grams: 100, logSource: 'text' }],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_SAVED', message: 'Allerede gemt.' });
  });

  it('maps network failures and unknown errors to Danish messages', async () => {
    const offline = setup(() => {
      throw new TypeError('Network request failed');
    });
    await expect(offline.api.getDiary('2026-11-27')).rejects.toMatchObject({
      status: 0,
      message: da.common.networkError,
    });
    const html = setup(() => new Response('<html>502</html>', { status: 502 }));
    await expect(html.api.getDiary('2026-11-27')).rejects.toMatchObject({
      status: 502,
      message: da.common.genericError,
    });
  });
});
