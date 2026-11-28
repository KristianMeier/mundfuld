import * as z from 'zod/mini';
import { BetaFeatures } from './beta.js';

/** The word the user must type to delete the account (SPEC.md F11). */
export const DELETE_ACCOUNT_CONFIRMATION = 'SLET';

/** DELETE /api/me body. The server checks the word too, so a stray request cannot delete. */
export const DeleteAccountInput = z.object({ confirm: z.literal(DELETE_ACCOUNT_CONFIRMATION) });
export type DeleteAccountInput = z.infer<typeof DeleteAccountInput>;

/**
 * PATCH /api/profile: settings that can change one at a time. At least one field;
 * `betaFeatures` replaces the whole list of switched-on beta features.
 */
export const ProfilePatchInput = z
  .object({
    autoSendTranscript: z.optional(z.boolean()),
    betaFeatures: z.optional(BetaFeatures),
  })
  .check(
    z.refine(
      (p) => p.autoSendTranscript !== undefined || p.betaFeatures !== undefined,
      'Nothing to change',
    ),
  );
export type ProfilePatchInput = z.infer<typeof ProfilePatchInput>;

/** Version of the GET /api/me/export format. Bump when fields change meaning. */
export const EXPORT_FORMAT_VERSION = 1;

/** Filename for the export download: mundfuld-data-YYYY-MM-DD.json. */
export function exportFileName(localDate: string): string {
  return `mundfuld-data-${localDate}.json`;
}

const ts = z.nullable(z.string());

/**
 * GET /api/me/export. Everything stored about the user. Never contains password hashes,
 * session tokens, OAuth tokens or other users' data.
 */
export const UserExport = z.object({
  format: z.literal('mundfuld-export'),
  version: z.number(),
  exportedAt: z.string(),
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    image: z.nullable(z.string()),
    createdAt: z.string(),
    updatedAt: z.string(),
    isDemo: z.boolean(),
    demoExpiresAt: ts,
    healthDataConsentAt: ts,
    adultConfirmedAt: ts,
  }),
  accounts: z.array(
    z.object({ providerId: z.string(), createdAt: z.string(), updatedAt: z.string() }),
  ),
  sessions: z.array(
    z.object({
      createdAt: z.string(),
      updatedAt: z.string(),
      expiresAt: z.string(),
      ipAddress: z.nullable(z.string()),
      userAgent: z.nullable(z.string()),
    }),
  ),
  profile: z.nullable(
    z.object({
      kcalTarget: z.nullable(z.number()),
      proteinGTarget: z.nullable(z.number()),
      autoSendTranscript: z.boolean(),
      /** Added with the beta features (additive, so the format version stays 1). */
      betaFeatures: z.array(z.string()),
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  ),
  diaryEntries: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      meal: z.string(),
      foodId: z.string(),
      foodName: z.string(),
      foodSource: z.string(),
      grams: z.number(),
      unit: z.nullable(z.string()),
      unitCount: z.nullable(z.number()),
      kcal: z.number(),
      proteinG: z.number(),
      carbsG: z.number(),
      fatG: z.number(),
      logSource: z.string(),
      aiRequestId: z.nullable(z.string()),
      /** Beta "canteen": the saved place. Additive: format version stays 1. */
      placeId: z.nullable(z.string()),
      createdAt: z.string(),
    }),
  ),
  favorites: z.array(z.object({ foodId: z.string(), foodName: z.string(), createdAt: z.string() })),
  /** Added in M9 (additive, so the format version stays 1). */
  savedMeals: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      createdAt: z.string(),
      items: z.array(
        z.object({
          foodId: z.string(),
          foodName: z.string(),
          grams: z.number(),
          unit: z.nullable(z.string()),
          unitCount: z.nullable(z.number()),
        }),
      ),
    }),
  ),
  /** Activities from .FIT files or the demo (beta "garmin"). Additive: format version stays 1. */
  activities: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      startedAt: z.string(),
      sport: z.string(),
      durationS: z.number(),
      kcal: z.nullable(z.number()),
      source: z.string(),
      createdAt: z.string(),
    }),
  ),
  /** Saved places (beta "canteen"). Additive: format version stays 1. */
  places: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      lastUsedAt: z.nullable(z.string()),
      createdAt: z.string(),
    }),
  ),
  /** Beta "household": my membership (no other member's data). Additive: version stays 1. */
  household: z.nullable(z.object({ householdId: z.string(), joinedAt: z.string() })),
  /** My invitation links (never the token – only its hash is stored). */
  householdInvitations: z.array(
    z.object({ id: z.string(), createdAt: z.string(), expiresAt: z.string() }),
  ),
  /** Meals I shared ("sent") or that were shared with me ("received") and still wait. */
  sharedMeals: z.array(
    z.object({
      id: z.string(),
      direction: z.enum(['sent', 'received']),
      date: z.string(),
      meal: z.string(),
      createdAt: z.string(),
      expiresAt: z.string(),
      items: z.array(
        z.object({
          foodId: z.string(),
          foodName: z.string(),
          grams: z.number(),
          unit: z.nullable(z.string()),
          unitCount: z.nullable(z.number()),
        }),
      ),
    }),
  ),
  aiRequests: z.array(
    z.object({
      id: z.string(),
      inputModes: z.array(z.string()),
      transcript: z.nullable(z.string()),
      model: z.string(),
      inputTokens: z.nullable(z.number()),
      outputTokens: z.nullable(z.number()),
      scribeSeconds: z.nullable(z.number()),
      latencyMs: z.number(),
      status: z.string(),
      errorCode: z.nullable(z.string()),
      createdAt: z.string(),
    }),
  ),
});
export type UserExport = z.infer<typeof UserExport>;

/** GET /api/me/sources: imported dataset versions for "Kilder og licenser". */
export const DataSourcesResponse = z.object({
  sources: z.array(
    z.object({
      name: z.string(),
      version: z.string(),
      doi: z.nullable(z.string()),
      importedAt: z.string(),
    }),
  ),
});
export type DataSourcesResponse = z.infer<typeof DataSourcesResponse>;
