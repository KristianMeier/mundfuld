import {
  ApiErrorBody,
  DiaryDay,
  EntriesResponse,
  type NewEntriesInput,
  type ParseRequest,
  ParseResult,
} from '@mundfuld/shared';
import { da } from '@/i18n/da';

/** Error codes from the API (ErrorCode in shared) plus the two the client adds itself. */
export type ClientErrorCode = string;

/** An API failure with a Danish message that can be shown as is. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ClientErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type ApiClientDeps = {
  baseUrl: string;
  /** The Better Auth session cookie header (from @better-auth/expo, stored in SecureStore). */
  getCookie: () => string | null | undefined;
  /** Called on 401 so the app can drop its session and show the login screen. */
  onUnauthorized?: () => void;
  fetch?: typeof fetch;
};

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Typed client for the Mundfuld API (the same endpoints as the web app). Every response is
 * validated with the shared Zod schemas, so a server/app mismatch fails loudly instead of
 * rendering wrong numbers.
 */
export function createApiClient(deps: ApiClientDeps) {
  const doFetch = deps.fetch ?? fetch;

  async function request(method: 'GET' | 'POST', path: string, body?: unknown): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const cookie = deps.getCookie();
    if (cookie) headers['Cookie'] = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let res: Response;
    try {
      res = await doFetch(`${deps.baseUrl}${path}`, {
        method,
        headers,
        // The cookie is set by hand above; 'include' would interfere (Better Auth Expo docs).
        credentials: 'omit',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new ApiError(0, 'NETWORK', da.common.networkError);
    }

    const json: unknown = await res.json().catch(() => null);
    if (res.ok) return json;

    if (res.status === 401) {
      deps.onUnauthorized?.();
      throw new ApiError(401, 'UNAUTHORIZED', da.common.sessionExpired);
    }
    const parsed = ApiErrorBody.safeParse(json);
    if (parsed.success) {
      throw new ApiError(res.status, parsed.data.error.code, parsed.data.error.message);
    }
    throw new ApiError(res.status, 'INTERNAL_ERROR', da.common.genericError);
  }

  return {
    /** GET /api/diary?date=YYYY-MM-DD */
    async getDiary(date: string): Promise<DiaryDay> {
      return DiaryDay.parse(await request('GET', `/api/diary?date=${encodeURIComponent(date)}`));
    },
    /** POST /api/log/parse with text (the "Skriv" tab). */
    async parseText(input: ParseRequest): Promise<ParseResult> {
      return ParseResult.parse(await request('POST', '/api/log/parse', input));
    },
    /** POST /api/diary/entries – nutrition is always computed on the server. */
    async saveEntries(input: NewEntriesInput): Promise<EntriesResponse> {
      return EntriesResponse.parse(await request('POST', '/api/diary/entries', input));
    },
  };
}
