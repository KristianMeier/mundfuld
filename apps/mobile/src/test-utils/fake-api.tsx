import type { DiaryDay, DiaryEntry, FoodDetail, FoodSummary } from '@mundfuld/shared';
import { Slot } from 'expo-router';
import type { AuthService } from '@/lib/auth';
import { SessionProvider } from '@/lib/session';

/** Test helpers: a fake fetch that answers by method + path, and a signed-in layout. */

export type Call = { method: string; url: string; path: string; body: unknown };
type Handler = (call: Call) => unknown;
/** Return a number to send that status with no body (e.g. 204), else the JSON body (200). */
export type Routes = Record<string, Handler | unknown>;

export function fakeFetch(routes: Routes) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const call: Call = {
      method,
      url,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const bare = path.split('?')[0] ?? path;
    const key = [`${method} ${path}`, `${method} ${bare}`].find((k) => k in routes);
    if (!key) {
      return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Ukendt' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const route = routes[key];
    const out = typeof route === 'function' ? (route as Handler)(call) : route;
    if (typeof out === 'number') return new Response(null, { status: out });
    return new Response(JSON.stringify(out), {
      status: method === 'POST' && !path.startsWith('/api/favorites') ? 201 : 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const user = { id: 'u1', name: 'Sofie', email: 'sofie@example.com', needsConsent: false };

export function signedInAuth(): AuthService {
  return {
    getSession: jest.fn(async () => user),
    signIn: jest.fn(async () => user),
    signUp: jest.fn(async () => user),
    startDemo: jest.fn(async () => user),
    signOut: jest.fn(async () => undefined),
    getCookie: jest.fn(async () => 'better-auth.session_token=abc'),
    signInSocial: jest.fn(async () => user),
    acceptConsent: jest.fn(async () => user),
  };
}

export function layoutWith(fetchImpl: typeof fetch) {
  const auth = signedInAuth();
  return function TestLayout() {
    return (
      <SessionProvider auth={auth} baseUrl="https://api.test" fetch={fetchImpl}>
        <Slot />
      </SessionProvider>
    );
  };
}

// --- Fixtures (ids are valid UUIDs, as the API's schemas require) ---------------------------

export const RUGBROED_ID = '6f1c1f3e-8c7a-4a43-9d8e-0e1f2a3b4c5d';
export const SKYR_ID = '7a2d2e4f-9d8b-4b54-8e9f-1f2a3b4c5d6e';
export const ENTRY_ID = '8b3e3f50-ae9c-4c65-9fa0-2a3b4c5d6e7f';
export const SAVED_MEAL_ID = '9c4f4061-bfad-4d76-a0b1-3b4c5d6e7f80';

const per100 = { kcal: 210, protein: 6, carbs: 38, fat: 2, fiber: 7, sugar: 2, salt: 1 };

export const rugbroedSummary: FoodSummary = {
  id: RUGBROED_ID,
  name: 'Rugbrød, fuldkorn',
  source: 'fcdb',
  brand: null,
  category: 'Brød',
  per100g: per100,
  score: 0.9,
};

export const skyrSummary: FoodSummary = {
  id: SKYR_ID,
  name: 'Skyr, naturel',
  source: 'fcdb',
  brand: null,
  category: 'Mælkeprodukter',
  per100g: { kcal: 63, protein: 11, carbs: 4, fat: 0.2, fiber: 0, sugar: 4, salt: 0.1 },
  score: 0.8,
};

export const rugbroedDetail: FoodDetail = {
  id: RUGBROED_ID,
  name: 'Rugbrød, fuldkorn',
  source: 'fcdb',
  brand: null,
  category: 'Brød',
  per100g: per100,
  portionUnits: [{ unit: 'skive', grams: 45 }],
  isFavorite: false,
};

export const entry: DiaryEntry = {
  id: ENTRY_ID,
  date: '2026-11-27',
  meal: 'breakfast',
  foodId: RUGBROED_ID,
  foodName: 'Rugbrød, fuldkorn',
  source: 'fcdb',
  grams: 90,
  unit: 'skive',
  unitCount: 2,
  logSource: 'search',
  nutrition: { kcal: 189, protein: 5.4, carbs: 34.2, fat: 1.8 },
};

const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
const emptyMeal = { entries: [], totals: zero };

export function dayWith(date: string, entries: DiaryEntry[] = []): DiaryDay {
  const breakfast = entries.filter((e) => e.meal === 'breakfast').map((e) => ({ ...e, date }));
  const totals = breakfast.length ? entry.nutrition : zero;
  return {
    date,
    targets: { kcal: 2000, protein: 90 },
    totals,
    meals: {
      breakfast: { entries: breakfast, totals },
      lunch: emptyMeal,
      dinner: emptyMeal,
      snack: emptyMeal,
    },
  };
}
