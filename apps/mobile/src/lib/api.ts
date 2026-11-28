import {
  ActivitiesDay,
  AddActivitiesResponse,
  type NewActivity,
  ApiErrorBody,
  TranscribeResponse,
  BarcodeProduct,
  DataSourcesResponse,
  DELETE_ACCOUNT_CONFIRMATION,
  HistoryResponse,
  type ProfilePatchInput,
  type CopyMealInput,
  DiaryDay,
  DiaryEntry,
  EntriesResponse,
  FoodDetail,
  FoodSearchResponse,
  type FoodSummary,
  type GoalsInput,
  type Meal,
  type NewEntriesInput,
  type NewSavedMealInput,
  type ParseRequest,
  ParseResult,
  type PatchEntryInput,
  type Profile,
  ProfileResponse,
  SavedMeal,
  SavedMealsResponse,
  type AcceptSharedMealInput,
  CreatedInvitation,
  DietGuidelinesWeek,
  HouseholdResponse,
  InvitationPreview,
  ProteinSuggestions,
  RecipeParseResult,
  type RecipeSaveInput,
  ShareMealResponse,
  type SharedMealSuggestion,
  SharedMealsResponse,
  FoodSourceInfo,
  Place,
  PlacesResponse,
  RecentFoodsResponse,
  type RefineRequest,
  RefineResult,
} from '@mundfuld/shared';
import { da } from '@/i18n/da';
import { betaFeaturesToSave, profileForApp } from '@/lib/build-features';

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
  // The user's feature switches as stored on the server; the app only sees the ones its build
  // ships (src/config/features.json), but a PATCH must not drop the others.
  let storedBeta: readonly string[] = [];
  function seen<P extends Profile | null>(profile: P): P {
    if (profile) storedBeta = profile.betaFeatures;
    return profileForApp(profile);
  }

  async function request(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<unknown> {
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

    // --- M11 step 2: diary, search, favorites, saved meals, goals (keep grouped) ---

    /** PATCH /api/diary/entries/:id – amount and/or meal; the server recomputes nutrition. */
    async patchEntry(id: string, patch: PatchEntryInput): Promise<DiaryEntry> {
      return DiaryEntry.parse(
        await request('PATCH', `/api/diary/entries/${encodeURIComponent(id)}`, patch),
      );
    },
    /** DELETE /api/diary/entries/:id (204). */
    async deleteEntry(id: string): Promise<void> {
      await request('DELETE', `/api/diary/entries/${encodeURIComponent(id)}`);
    },
    /** POST /api/diary/copy – copies one meal; returns the new entries (empty = nothing to copy). */
    async copyMeal(input: CopyMealInput): Promise<DiaryEntry[]> {
      return EntriesResponse.parse(await request('POST', '/api/diary/copy', input)).entries;
    },
    /** GET /api/foods/search?q= (our own database only: FCDB + cached OFF). */
    async searchFoods(q: string): Promise<FoodSummary[]> {
      return FoodSearchResponse.parse(
        await request('GET', `/api/foods/search?q=${encodeURIComponent(q)}`),
      ).items;
    },
    /** GET /api/foods/search/off?q= – only on a button press (OFF rate limits). */
    async searchOff(q: string): Promise<FoodSummary[]> {
      return FoodSearchResponse.parse(
        await request('GET', `/api/foods/search/off?q=${encodeURIComponent(q)}`),
      ).items;
    },
    async recentFoods(): Promise<FoodSummary[]> {
      return FoodSearchResponse.parse(await request('GET', '/api/foods/recent')).items;
    },
    /** GET /api/foods/:id – with portion units and isFavorite. */
    async foodDetail(id: string): Promise<FoodDetail> {
      return FoodDetail.parse(await request('GET', `/api/foods/${encodeURIComponent(id)}`));
    },
    async favorites(): Promise<FoodSummary[]> {
      return FoodSearchResponse.parse(await request('GET', '/api/favorites')).items;
    },
    /** POST /api/favorites { foodId } or DELETE /api/favorites/:foodId (both 204). */
    async setFavorite(foodId: string, favorite: boolean): Promise<void> {
      if (favorite) await request('POST', '/api/favorites', { foodId });
      else await request('DELETE', `/api/favorites/${encodeURIComponent(foodId)}`);
    },
    async savedMeals(): Promise<SavedMeal[]> {
      return SavedMealsResponse.parse(await request('GET', '/api/saved-meals')).meals;
    },
    /** "Gem som måltid": the server copies the diary meal's foods and amounts. */
    async createSavedMeal(input: NewSavedMealInput): Promise<SavedMeal> {
      return SavedMeal.parse(await request('POST', '/api/saved-meals', input));
    },
    /** One tap: logs a saved meal (logSource 'repeat', nutrition from the current foods). */
    async logSavedMeal(id: string, date: string, meal: Meal): Promise<void> {
      EntriesResponse.parse(
        await request('POST', `/api/saved-meals/${encodeURIComponent(id)}/log`, { date, meal }),
      );
    },
    async deleteSavedMeal(id: string): Promise<void> {
      await request('DELETE', `/api/saved-meals/${encodeURIComponent(id)}`);
    },
    /** GET /api/profile – null until onboarding is finished or skipped. */
    async getProfile(): Promise<Profile | null> {
      return seen(ProfileResponse.parse(await request('GET', '/api/profile')).profile);
    },
    /** PUT /api/profile – the optional targets (PATCH takes autoSendTranscript and betaFeatures). */
    async saveGoals(goals: GoalsInput): Promise<Profile | null> {
      return seen(ProfileResponse.parse(await request('PUT', '/api/profile', goals)).profile);
    },

    // --- M11 step 4: barcode, history, settings ---
    /** GET /api/foods/barcode/:ean – ean must already be normalised (normalizeBarcode). */
    async getBarcodeProduct(ean: string): Promise<BarcodeProduct> {
      return BarcodeProduct.parse(
        await request('GET', `/api/foods/barcode/${encodeURIComponent(ean)}`),
      );
    },
    /** GET /api/history?from=&to= (both inclusive, local dates). */
    async getHistory(from: string, to: string): Promise<HistoryResponse> {
      const q = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      return HistoryResponse.parse(await request('GET', `/api/history?${q}`));
    },
    /** PATCH /api/profile – single settings such as "Send automatisk". */
    async patchProfile(input: ProfilePatchInput): Promise<ProfileResponse> {
      const body = input.betaFeatures
        ? { ...input, betaFeatures: betaFeaturesToSave(input.betaFeatures, storedBeta) }
        : input;
      const res = ProfileResponse.parse(await request('PATCH', '/api/profile', body));
      return { ...res, profile: seen(res.profile) };
    },
    /** GET /api/me/sources – imported dataset versions. */
    async getSources(): Promise<DataSourcesResponse> {
      return DataSourcesResponse.parse(await request('GET', '/api/me/sources'));
    },
    /**
     * GET /api/me/export?dato= as pretty JSON text. Only the format marker is checked: parsing
     * with UserExport would drop fields the server adds later, and the export must be complete.
     */
    async exportData(localDate: string): Promise<string> {
      const json = await request('GET', `/api/me/export?dato=${encodeURIComponent(localDate)}`);
      if ((json as { format?: unknown } | null)?.format !== 'mundfuld-export') {
        throw new ApiError(200, 'INTERNAL_ERROR', da.common.genericError);
      }
      return JSON.stringify(json, null, 2);
    },
    /** DELETE /api/me – deletes the account and all data (204). */
    async deleteAccount(): Promise<void> {
      await request('DELETE', '/api/me', { confirm: DELETE_ACCOUNT_CONFIRMATION });
    },
    // --- end of M11 step 4 ---
    // --- M11 step 3: AI logging (voice, photo, photo + voice) -----------------------------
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
      canteen?: boolean;
    }): Promise<ParseResult> {
      const form = new FormData();
      form.append('localTime', input.localTime);
      if (input.meal) form.append('meal', input.meal);
      appendFile(form, 'image', input.image);
      if (input.audio) appendFile(form, 'audio', input.audio);
      // Beta "canteen": the server ignores it without a photo or without the switch.
      if (input.canteen) form.append('canteen', 'true');
      return ParseResult.parse(await request('POST', '/api/log/parse', form));
    },
    // --- end of M11 step 3 ---
    // --- Beta logging features (sources, refine, canteen) ---------------------------------
    /** Beta "sources": GET /api/foods/:id/source – where the nutrition values come from. */
    async foodSource(id: string): Promise<FoodSourceInfo> {
      return FoodSourceInfo.parse(
        await request('GET', `/api/foods/${encodeURIComponent(id)}/source`),
      );
    },
    /** Beta "refine": POST /api/log/refine – an edit list for the review rows. */
    async refine(input: RefineRequest): Promise<RefineResult> {
      return RefineResult.parse(await request('POST', '/api/log/refine', input));
    },
    /** Beta "canteen": GET /api/places (most recently used first). */
    async places(): Promise<Place[]> {
      return PlacesResponse.parse(await request('GET', '/api/places')).places;
    },
    /** POST /api/places – an existing name returns that place. */
    async createPlace(name: string): Promise<Place> {
      return Place.parse(await request('POST', '/api/places', { name }));
    },
    async deletePlace(id: string): Promise<void> {
      await request('DELETE', `/api/places/${encodeURIComponent(id)}`);
    },
    /** GET /api/foods/recent?placeId= – the place's foods first (`fromPlace` of them). */
    async recentFoodsAt(placeId: string): Promise<RecentFoodsResponse> {
      return RecentFoodsResponse.parse(
        await request('GET', `/api/foods/recent?placeId=${encodeURIComponent(placeId)}`),
      );
    },
    // --- end of beta logging features ---
    // --- Beta "garmin": activities (only the summary parsed on the phone is sent) ----------
    /** GET /api/activities?date= – the day's activities and burned kcal. */
    async getActivities(date: string): Promise<ActivitiesDay> {
      return ActivitiesDay.parse(
        await request('GET', `/api/activities?date=${encodeURIComponent(date)}`),
      );
    },
    /** POST /api/activities – duplicates (same start time) are skipped and counted. */
    async addActivities(activities: NewActivity[]): Promise<AddActivitiesResponse> {
      return AddActivitiesResponse.parse(await request('POST', '/api/activities', { activities }));
    },
    async deleteActivity(id: string): Promise<void> {
      await request('DELETE', `/api/activities/${encodeURIComponent(id)}`);
    },
    // --- Beta "whatsMissing", "dietGuidelines", "household", "recipes" ---------------------
    /** GET /api/suggestions/protein?date= – protein suggestions from FCDB (no Claude call). */
    async getProteinSuggestions(date: string): Promise<ProteinSuggestions> {
      return ProteinSuggestions.parse(
        await request('GET', `/api/suggestions/protein?date=${encodeURIComponent(date)}`),
      );
    },
    /** GET /api/diet-guidelines?week= (any day in the week; Monday–Sunday is used). */
    async getDietGuidelines(week: string): Promise<DietGuidelinesWeek> {
      return DietGuidelinesWeek.parse(
        await request('GET', `/api/diet-guidelines?week=${encodeURIComponent(week)}`),
      );
    },
    async getHousehold(): Promise<HouseholdResponse> {
      return HouseholdResponse.parse(await request('GET', '/api/household'));
    },
    /** A single-use invitation; the token is only returned here (it goes in the link's #). */
    async createInvitation(): Promise<CreatedInvitation> {
      return CreatedInvitation.parse(await request('POST', '/api/household/invitations', {}));
    },
    async revokeInvitation(id: string): Promise<void> {
      await request('DELETE', `/api/household/invitations/${encodeURIComponent(id)}`);
    },
    /** The token is sent in the body only, never in a URL. */
    async previewInvitation(token: string): Promise<InvitationPreview> {
      return InvitationPreview.parse(
        await request('POST', '/api/household/invitations/preview', { token }),
      );
    },
    async acceptInvitation(token: string): Promise<HouseholdResponse> {
      return HouseholdResponse.parse(
        await request('POST', '/api/household/invitations/accept', { token }),
      );
    },
    async leaveHousehold(): Promise<void> {
      await request('DELETE', '/api/household/membership');
    },
    /** "Del": the server copies my own diary meal; returns how many got it. */
    async shareMeal(date: string, meal: Meal, toUserIds: string[]): Promise<number> {
      return ShareMealResponse.parse(
        await request('POST', '/api/household/shares', { date, meal, toUserIds }),
      ).shared;
    },
    async incomingShares(): Promise<SharedMealSuggestion[]> {
      return SharedMealsResponse.parse(await request('GET', '/api/household/shares')).suggestions;
    },
    async acceptShare(id: string, input: AcceptSharedMealInput): Promise<DiaryEntry[]> {
      return EntriesResponse.parse(
        await request('POST', `/api/household/shares/${encodeURIComponent(id)}/accept`, input),
      ).entries;
    },
    async dismissShare(id: string): Promise<void> {
      await request('DELETE', `/api/household/shares/${encodeURIComponent(id)}`);
    },
    /** POST /api/recipes/parse – one AI request; names and amounts only, nutrition from foods. */
    async parseRecipe(text: string): Promise<RecipeParseResult> {
      return RecipeParseResult.parse(await request('POST', '/api/recipes/parse', { text }));
    },
    /** Amounts for the whole recipe; the server divides them by `servings`. */
    async saveRecipe(input: RecipeSaveInput): Promise<SavedMeal> {
      return SavedMeal.parse(await request('POST', '/api/recipes', input));
    },
  };
}

/** React Native's FormData takes `{ uri, name, type }` as a file part (not in the DOM types). */
function appendFile(form: FormData, field: string, file: UploadFile): void {
  form.append(field, { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
}
