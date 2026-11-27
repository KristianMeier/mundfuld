import {
  ApiErrorBody,
  DiaryDay,
  EntriesResponse,
  FoodDetail,
  type Meal,
  type NewEntriesInput,
  type Profile,
  ProfileResponse,
  TranscribeResponse,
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

/**
 * A local file for a multipart upload. React Native's FormData sends `{ uri, name, type }`
 * parts as files (the native networking layer reads the file); no Blob is needed.
 */
export type UploadFile = { uri: string; name: string; type: string };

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
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    // Multipart: let fetch set Content-Type with the boundary.
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

    let res: Response;
    try {
      res = await doFetch(`${deps.baseUrl}${path}`, {
        method,
        headers,
        // The cookie is set by hand above; 'include' would interfere (Better Auth Expo docs).
        credentials: 'omit',
        ...(body !== undefined ? { body: isForm ? body : JSON.stringify(body) } : {}),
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

    // --- M11 step 3: AI logging (voice, photo, photo + voice) -----------------------------
    /** GET /api/profile → null until onboarding is done. Used for "Send automatisk". */
    async getProfile(): Promise<Profile | null> {
      return ProfileResponse.parse(await request('GET', '/api/profile')).profile;
    },
    /** GET /api/foods/:id – the food's household units for "Ret mængde". */
    async getFoodDetail(id: string): Promise<FoodDetail> {
      return FoodDetail.parse(await request('GET', `/api/foods/${encodeURIComponent(id)}`));
    },
    /**
     * POST /api/log/transcribe, multipart field `audio` (M5). The returned aiRequestId goes
     * into parseText so one voice logging counts as one AI request.
     */
    async transcribe(audio: UploadFile): Promise<TranscribeResponse> {
      const form = new FormData();
      appendFile(form, 'audio', audio);
      return TranscribeResponse.parse(await request('POST', '/api/log/transcribe', form));
    },
    /**
     * Photo (M6): multipart POST /api/log/parse with `image` (+ `audio` for "Billede + tale")
     * in ONE call; the server transcribes and parses in one ai_requests row.
     */
    async parseMedia(input: {
      image: UploadFile;
      audio?: UploadFile;
      meal?: Meal;
      localTime: string;
    }): Promise<ParseResult> {
      const form = new FormData();
      form.append('localTime', input.localTime);
      if (input.meal) form.append('meal', input.meal);
      appendFile(form, 'image', input.image);
      if (input.audio) appendFile(form, 'audio', input.audio);
      return ParseResult.parse(await request('POST', '/api/log/parse', form));
    },
  };
}

/** React Native's FormData takes `{ uri, name, type }` as a file part (not in the DOM types). */
function appendFile(form: FormData, field: string, file: UploadFile): void {
  form.append(field, { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
}
