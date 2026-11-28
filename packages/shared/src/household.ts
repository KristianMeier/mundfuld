import * as z from 'zod/mini';
import { IsoDate, Meal } from './diary.js';
import { FoodSource } from './foods.js';

/**
 * Beta "household" (TODO 8.6 "Fælles aftensmad"). Users join a household through a single-use
 * invitation link; a member can share a diary meal with other members as a *suggestion*. The
 * receiver adjusts their own portion and saves it themselves – nothing is ever written into
 * another user's diary. Other members only ever see a first name, never an email.
 */

/** Most members in one household (a family, a shared flat). */
export const HOUSEHOLD_MAX_MEMBERS = 6;
/** An invitation link works this long, and only once. */
export const HOUSEHOLD_INVITATION_TTL_DAYS = 7;
/** Most unused, unexpired invitation links one user can have at a time. */
export const HOUSEHOLD_ACTIVE_INVITATIONS_MAX = 3;
/** A shared meal waits this long for the receiver before it disappears. */
export const SHARED_MEAL_TTL_DAYS = 3;
/** Most pending suggestions one user can receive (older ones expire on their own). */
export const SHARED_MEALS_PENDING_MAX = 20;
/** Name shown when a user's name cannot be shown safely (empty, or derived from the email). */
export const HOUSEHOLD_FALLBACK_NAME = 'Mundfuld-bruger';

/**
 * The only part of another member's name we show: the first word of the account name. A name
 * that is the email's local part (Google/Apple without a name) or looks like an email is never
 * shown – the other member must not learn the email.
 */
export function householdFirstName(name: string | null | undefined, email?: string | null): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed || trimmed.includes('@')) return HOUSEHOLD_FALLBACK_NAME;
  const local = email?.split('@')[0]?.trim().toLowerCase();
  if (local && trimmed.toLowerCase() === local) return HOUSEHOLD_FALLBACK_NAME;
  const first = trimmed.split(/\s+/)[0] ?? '';
  return first.slice(0, 40) || HOUSEHOLD_FALLBACK_NAME;
}

/** A Better Auth user id (not a uuid). */
const UserId = z.string().check(z.minLength(1), z.maxLength(64));

export const HouseholdMember = z.object({
  id: z.string(),
  firstName: z.string(),
  isMe: z.boolean(),
  joinedAt: z.string(),
});
export type HouseholdMember = z.infer<typeof HouseholdMember>;

/** One of my own invitation links (the token itself is only shown once, when it is made). */
export const HouseholdInvitation = z.object({
  id: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type HouseholdInvitation = z.infer<typeof HouseholdInvitation>;

/** GET /api/household */
export const HouseholdResponse = z.object({
  household: z.nullable(z.object({ id: z.string(), members: z.array(HouseholdMember) })),
  invitations: z.array(HouseholdInvitation),
});
export type HouseholdResponse = z.infer<typeof HouseholdResponse>;

/** POST /api/household/invitations → the secret token, shown once (put in the link's #). */
export const CreatedInvitation = z.object({
  id: z.string(),
  token: z.string(),
  expiresAt: z.string(),
});
export type CreatedInvitation = z.infer<typeof CreatedInvitation>;

/** 32 random bytes, base64url. Sent in the body, never in a URL path or query. */
export const InvitationToken = z.string().check(z.regex(/^[A-Za-z0-9_-]{43}$/));

/** POST /api/household/invitations/preview and …/accept */
export const InvitationTokenInput = z.object({ token: InvitationToken });
export type InvitationTokenInput = z.infer<typeof InvitationTokenInput>;

/** What the invitee sees before accepting. */
export const InvitationPreview = z.object({
  inviterFirstName: z.string(),
  memberCount: z.number(),
  expiresAt: z.string(),
});
export type InvitationPreview = z.infer<typeof InvitationPreview>;

/**
 * POST /api/household/shares: "Del med …" on a diary meal. The server copies the foods and
 * amounts of the sender's own meal – the client never sends foods or numbers.
 */
export const ShareMealInput = z.object({
  date: IsoDate,
  meal: Meal,
  toUserIds: z.array(UserId).check(
    z.minLength(1),
    z.maxLength(HOUSEHOLD_MAX_MEMBERS - 1),
    z.refine((ids) => new Set(ids).size === ids.length, 'Duplicate receiver'),
  ),
});
export type ShareMealInput = z.infer<typeof ShareMealInput>;

export const ShareMealResponse = z.object({ shared: z.number() });
export type ShareMealResponse = z.infer<typeof ShareMealResponse>;

const Per100gMacros = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
});

export const SharedMealItem = z.object({
  id: z.string(),
  foodId: z.string(),
  foodName: z.string(),
  source: FoodSource,
  /** The sender's amount – a starting point the receiver adjusts. */
  grams: z.number(),
  unit: z.nullable(z.string()),
  unitCount: z.nullable(z.number()),
  /** From the food data (FCDB/OFF), so the client can show kcal while the portion changes. */
  per100g: Per100gMacros,
});
export type SharedMealItem = z.infer<typeof SharedMealItem>;

/** A meal another member suggested to me. */
export const SharedMealSuggestion = z.object({
  id: z.string(),
  fromFirstName: z.string(),
  date: z.string(),
  meal: Meal,
  createdAt: z.string(),
  expiresAt: z.string(),
  items: z.array(SharedMealItem),
});
export type SharedMealSuggestion = z.infer<typeof SharedMealSuggestion>;

/** GET /api/household/shares: my pending, unexpired suggestions. */
export const SharedMealsResponse = z.object({ suggestions: z.array(SharedMealSuggestion) });
export type SharedMealsResponse = z.infer<typeof SharedMealsResponse>;

/**
 * POST /api/household/shares/:id/accept: the receiver's own portion. Items reference the
 * suggestion's items (food comes from there); leaving an item out skips it.
 */
export const AcceptSharedMealInput = z.object({
  date: IsoDate,
  meal: Meal,
  items: z
    .array(
      z.object({
        itemId: z.string().check(z.uuid()),
        grams: z.number().check(z.gt(0), z.maximum(5000)),
        unit: z.optional(z.nullable(z.string().check(z.maxLength(20)))),
        unitCount: z.optional(z.nullable(z.number().check(z.gt(0), z.maximum(100)))),
      }),
    )
    .check(
      z.minLength(1),
      z.maxLength(30),
      z.refine((items) => new Set(items.map((i) => i.itemId)).size === items.length, 'Duplicate'),
    ),
});
export type AcceptSharedMealInput = z.infer<typeof AcceptSharedMealInput>;
