import { createHash, randomBytes } from 'node:crypto';
import { and, asc, count, eq, gt, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import {
  type AcceptSharedMealInput,
  type CreatedInvitation,
  type DiaryEntry,
  HOUSEHOLD_ACTIVE_INVITATIONS_MAX,
  HOUSEHOLD_INVITATION_TTL_DAYS,
  HOUSEHOLD_MAX_MEMBERS,
  type HouseholdResponse,
  type InvitationPreview,
  type Meal,
  SHARED_MEALS_PENDING_MAX,
  SHARED_MEAL_TTL_DAYS,
  type ShareMealInput,
  type SharedMealSuggestion,
  householdFirstName,
} from '@mundfuld/shared';
import {
  diaryEntries,
  foods,
  householdInvitations,
  householdMembers,
  households,
  profiles,
  sharedMealItems,
  sharedMeals,
  users,
} from '../db/schema.js';
import { addEntries } from './diary.js';
import type { AppDb } from './food-search.js';

type HouseholdErrorCode =
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'EMPTY_MEAL'
  | 'TOO_MANY'
  | 'ALREADY_IN_HOUSEHOLD'
  | 'HOUSEHOLD_FULL'
  | 'INVITATION_INVALID';

/** Household user errors; routes turn them into a 4xx with a Danish message. */
export class HouseholdError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409,
    readonly code: HouseholdErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const DAY_MS = 24 * 3600_000;
/** A claim older than this is a crashed accept; the suggestion can be accepted again. */
const CLAIM_TIMEOUT_MS = 60_000;

const INVALID_INVITATION = new HouseholdError(
  404,
  'INVITATION_INVALID',
  'Invitationen findes ikke, er brugt eller udløbet. Bed om et nyt link.',
);
const SHARE_NOT_FOUND = () =>
  new HouseholdError(404, 'NOT_FOUND', 'Forslaget findes ikke længere.');

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** The household the user is in, or null. */
export async function householdIdOf(db: AppDb, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ householdId: householdMembers.householdId })
    .from(householdMembers)
    .where(eq(householdMembers.userId, userId));
  return row?.householdId ?? null;
}

async function memberCount(db: AppDb, householdId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(householdMembers)
    .where(eq(householdMembers.householdId, householdId));
  return Number(row?.n ?? 0);
}

/** First name only (never email) of a user, for the other members. */
async function firstNameOf(db: AppDb, userId: string): Promise<string> {
  const [row] = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  return householdFirstName(row?.name, row?.email);
}

/** My household (members by first name) and my own unused, unexpired invitation links. */
export async function getHousehold(db: AppDb, userId: string): Promise<HouseholdResponse> {
  const now = new Date();
  const [householdId, invitations] = await Promise.all([
    householdIdOf(db, userId),
    db
      .select({
        id: householdInvitations.id,
        createdAt: householdInvitations.createdAt,
        expiresAt: householdInvitations.expiresAt,
      })
      .from(householdInvitations)
      .where(
        and(eq(householdInvitations.inviterId, userId), gt(householdInvitations.expiresAt, now)),
      )
      .orderBy(asc(householdInvitations.createdAt)),
  ]);
  const invitationList = invitations.map((i) => ({
    id: i.id,
    createdAt: i.createdAt.toISOString(),
    expiresAt: i.expiresAt.toISOString(),
  }));
  if (!householdId) return { household: null, invitations: invitationList };

  // Only id, name and join time are read for the other members – never their email for output.
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      joinedAt: householdMembers.joinedAt,
    })
    .from(householdMembers)
    .innerJoin(users, eq(users.id, householdMembers.userId))
    .where(eq(householdMembers.householdId, householdId))
    .orderBy(asc(householdMembers.joinedAt));
  return {
    household: {
      id: householdId,
      members: rows.map((r) => ({
        id: r.id,
        firstName: householdFirstName(r.name, r.email),
        isMe: r.id === userId,
        joinedAt: r.joinedAt.toISOString(),
      })),
    },
    invitations: invitationList,
  };
}

/**
 * Makes a single-use invitation link (the inviter's half of "both must accept"). The token is
 * returned once; only its hash is stored.
 */
export async function createInvitation(
  db: AppDb,
  userId: string,
  now = new Date(),
): Promise<CreatedInvitation> {
  const householdId = await householdIdOf(db, userId);
  if (householdId && (await memberCount(db, householdId)) >= HOUSEHOLD_MAX_MEMBERS) {
    throw new HouseholdError(
      409,
      'HOUSEHOLD_FULL',
      `Husstanden er fuld (højst ${HOUSEHOLD_MAX_MEMBERS} personer).`,
    );
  }
  const [active] = await db
    .select({ n: count() })
    .from(householdInvitations)
    .where(
      and(eq(householdInvitations.inviterId, userId), gt(householdInvitations.expiresAt, now)),
    );
  if (Number(active?.n ?? 0) >= HOUSEHOLD_ACTIVE_INVITATIONS_MAX) {
    throw new HouseholdError(
      409,
      'TOO_MANY',
      `Du har allerede ${HOUSEHOLD_ACTIVE_INVITATIONS_MAX} aktive invitationer. Træk en tilbage, eller vent til den udløber.`,
    );
  }
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + HOUSEHOLD_INVITATION_TTL_DAYS * DAY_MS);
  const [row] = await db
    .insert(householdInvitations)
    .values({ inviterId: userId, tokenHash: hashInvitationToken(token), expiresAt })
    .returning({ id: householdInvitations.id });
  return { id: (row as { id: string }).id, token, expiresAt: expiresAt.toISOString() };
}

async function validInvitation(db: AppDb, token: string, now: Date) {
  const [inv] = await db
    .select({
      id: householdInvitations.id,
      inviterId: householdInvitations.inviterId,
      expiresAt: householdInvitations.expiresAt,
    })
    .from(householdInvitations)
    .where(
      and(
        eq(householdInvitations.tokenHash, hashInvitationToken(token)),
        gt(householdInvitations.expiresAt, now),
      ),
    );
  if (!inv) throw INVALID_INVITATION;
  return inv;
}

function rejectOwnLink(inviterId: string, userId: string): void {
  if (inviterId === userId) {
    throw new HouseholdError(
      400,
      'VALIDATION_FAILED',
      'Det er dit eget link. Send det til den, du vil dele aftensmad med.',
    );
  }
}

/** What the invitee sees before accepting: the inviter's first name, never the email. */
export async function previewInvitation(
  db: AppDb,
  userId: string,
  token: string,
  now = new Date(),
): Promise<InvitationPreview> {
  const inv = await validInvitation(db, token, now);
  rejectOwnLink(inv.inviterId, userId);
  const householdId = await householdIdOf(db, inv.inviterId);
  return {
    inviterFirstName: await firstNameOf(db, inv.inviterId),
    memberCount: householdId ? await memberCount(db, householdId) : 1,
    expiresAt: inv.expiresAt.toISOString(),
  };
}

/**
 * The invitee's half of "both must accept". Joins the inviter's household (made now if the
 * inviter has none), uses up the link and switches on the beta feature for the invitee.
 */
export async function acceptInvitation(
  db: AppDb,
  userId: string,
  token: string,
  now = new Date(),
): Promise<HouseholdResponse> {
  const inv = await validInvitation(db, token, now);
  rejectOwnLink(inv.inviterId, userId);

  const [mine, theirs] = await Promise.all([
    householdIdOf(db, userId),
    householdIdOf(db, inv.inviterId),
  ]);
  if (mine) {
    throw new HouseholdError(
      409,
      'ALREADY_IN_HOUSEHOLD',
      mine === theirs
        ? 'I er allerede i samme husstand.'
        : 'Du er allerede i en husstand. Forlad den under Indstillinger først.',
    );
  }
  const full = () =>
    new HouseholdError(
      409,
      'HOUSEHOLD_FULL',
      `Husstanden er fuld (højst ${HOUSEHOLD_MAX_MEMBERS} personer).`,
    );
  if (theirs && (await memberCount(db, theirs)) >= HOUSEHOLD_MAX_MEMBERS) throw full();

  // Single use: whoever deletes the row first gets it.
  const used = await db
    .delete(householdInvitations)
    .where(and(eq(householdInvitations.id, inv.id), gt(householdInvitations.expiresAt, now)))
    .returning({ id: householdInvitations.id });
  if (used.length === 0) throw INVALID_INVITATION;

  let householdId = theirs;
  if (!householdId) {
    const [created] = await db.insert(households).values({}).returning({ id: households.id });
    await db
      .insert(householdMembers)
      .values({ userId: inv.inviterId, householdId: (created as { id: string }).id })
      .onConflictDoNothing();
    // The inviter may have joined another household meanwhile; follow where they are.
    householdId = await householdIdOf(db, inv.inviterId);
    if (householdId !== created?.id) await deleteIfEmpty(db, (created as { id: string }).id);
    if (!householdId) throw INVALID_INVITATION;
  }
  const joined = await db
    .insert(householdMembers)
    .values({ userId, householdId })
    .onConflictDoNothing()
    .returning({ userId: householdMembers.userId });
  if (joined.length === 0) {
    throw new HouseholdError(409, 'ALREADY_IN_HOUSEHOLD', 'Du er allerede i en husstand.');
  }
  if ((await memberCount(db, householdId)) > HOUSEHOLD_MAX_MEMBERS) {
    // Two links accepted at the same moment: the later one steps back out.
    await db.delete(householdMembers).where(eq(householdMembers.userId, userId));
    throw full();
  }
  // The link is the invitee's way in: switch the feature on so the UI appears.
  await db
    .update(profiles)
    .set({ betaFeatures: sql`array_append(${profiles.betaFeatures}, 'household')` })
    .where(
      and(eq(profiles.userId, userId), sql`not ('household' = any(${profiles.betaFeatures}))`),
    );
  return getHousehold(db, userId);
}

export async function revokeInvitation(db: AppDb, userId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(householdInvitations)
    .where(and(eq(householdInvitations.id, id), eq(householdInvitations.inviterId, userId)))
    .returning({ id: householdInvitations.id });
  if (deleted.length === 0) {
    throw new HouseholdError(404, 'NOT_FOUND', 'Invitationen findes ikke.');
  }
}

async function deleteIfEmpty(db: AppDb, householdId: string): Promise<void> {
  if ((await memberCount(db, householdId)) === 0) {
    await db.delete(households).where(eq(households.id, householdId));
  }
}

/**
 * Leaves the household (either side can end the connection at any time). Removes every
 * pending suggestion to or from the user and their invitation links. A household with one
 * member left is dissolved.
 */
export async function leaveHousehold(db: AppDb, userId: string): Promise<void> {
  const householdId = await householdIdOf(db, userId);
  if (!householdId) throw new HouseholdError(404, 'NOT_FOUND', 'Du er ikke i en husstand.');
  await db.delete(householdMembers).where(eq(householdMembers.userId, userId));
  await db
    .delete(sharedMeals)
    .where(or(eq(sharedMeals.fromUserId, userId), eq(sharedMeals.toUserId, userId)));
  await db.delete(householdInvitations).where(eq(householdInvitations.inviterId, userId));
  if ((await memberCount(db, householdId)) <= 1) {
    // ON DELETE CASCADE removes the last membership.
    await db.delete(households).where(eq(households.id, householdId));
  }
}

/**
 * "Del med …": copies the sender's own diary meal as a suggestion to members of the same
 * household. Nothing is written into the receivers' diaries.
 */
export async function shareMeal(
  db: AppDb,
  userId: string,
  input: ShareMealInput,
  now = new Date(),
): Promise<{ shared: number }> {
  const householdId = await householdIdOf(db, userId);
  if (!householdId) {
    throw new HouseholdError(403, 'FORBIDDEN', 'Du er ikke i en husstand.');
  }
  const receivers = input.toUserIds.filter((id) => id !== userId);
  const members = receivers.length
    ? await db
        .select({ userId: householdMembers.userId })
        .from(householdMembers)
        .where(
          and(
            eq(householdMembers.householdId, householdId),
            inArray(householdMembers.userId, receivers),
          ),
        )
    : [];
  if (receivers.length === 0 || members.length !== receivers.length) {
    throw new HouseholdError(404, 'NOT_FOUND', 'Personen er ikke i din husstand.');
  }

  const items = await db
    .select({
      foodId: diaryEntries.foodId,
      grams: diaryEntries.grams,
      unit: diaryEntries.unit,
      unitCount: diaryEntries.unitCount,
    })
    .from(diaryEntries)
    .where(
      and(
        eq(diaryEntries.userId, userId),
        eq(diaryEntries.date, input.date),
        eq(diaryEntries.meal, input.meal),
      ),
    )
    .orderBy(asc(diaryEntries.createdAt))
    .limit(30);
  if (items.length === 0) {
    throw new HouseholdError(400, 'EMPTY_MEAL', 'Måltidet er tomt – der er ikke noget at dele.');
  }

  const pending = await db
    .select({ toUserId: sharedMeals.toUserId, n: count() })
    .from(sharedMeals)
    .where(and(inArray(sharedMeals.toUserId, receivers), gt(sharedMeals.expiresAt, now)))
    .groupBy(sharedMeals.toUserId);
  if (pending.some((p) => Number(p.n) >= SHARED_MEALS_PENDING_MAX)) {
    throw new HouseholdError(
      409,
      'TOO_MANY',
      'Der venter allerede mange forslag. Prøv igen, når de er gemt eller udløbet.',
    );
  }

  const expiresAt = new Date(now.getTime() + SHARED_MEAL_TTL_DAYS * DAY_MS);
  const rows = await db
    .insert(sharedMeals)
    .values(
      receivers.map((toUserId) => ({
        fromUserId: userId,
        toUserId,
        date: input.date,
        meal: input.meal,
        expiresAt,
      })),
    )
    .returning({ id: sharedMeals.id });
  try {
    await db.insert(sharedMealItems).values(
      rows.flatMap((r) =>
        items.map((i, position) => ({
          sharedMealId: r.id,
          foodId: i.foodId,
          grams: i.grams,
          unit: i.unit,
          unitCount: i.unitCount,
          position,
        })),
      ),
    );
  } catch (err) {
    // No interactive transactions on neon-http: undo the empty suggestions by hand.
    await db.delete(sharedMeals).where(
      inArray(
        sharedMeals.id,
        rows.map((r) => r.id),
      ),
    );
    throw err;
  }
  return { shared: rows.length };
}

/** Pending, unexpired suggestions to the user, with the sender's first name only. */
export async function listIncomingShares(
  db: AppDb,
  userId: string,
  now = new Date(),
): Promise<SharedMealSuggestion[]> {
  const meals = await db
    .select({
      id: sharedMeals.id,
      date: sharedMeals.date,
      meal: sharedMeals.meal,
      createdAt: sharedMeals.createdAt,
      expiresAt: sharedMeals.expiresAt,
      fromName: users.name,
      fromEmail: users.email,
    })
    .from(sharedMeals)
    .innerJoin(users, eq(users.id, sharedMeals.fromUserId))
    .where(
      and(
        eq(sharedMeals.toUserId, userId),
        gt(sharedMeals.expiresAt, now),
        or(
          isNull(sharedMeals.claimedAt),
          lt(sharedMeals.claimedAt, new Date(now.getTime() - CLAIM_TIMEOUT_MS)),
        ),
      ),
    )
    .orderBy(asc(sharedMeals.createdAt));
  if (meals.length === 0) return [];
  const items = await db
    .select({
      id: sharedMealItems.id,
      sharedMealId: sharedMealItems.sharedMealId,
      foodId: sharedMealItems.foodId,
      foodName: foods.nameDa,
      source: foods.source,
      grams: sharedMealItems.grams,
      unit: sharedMealItems.unit,
      unitCount: sharedMealItems.unitCount,
      kcal: foods.kcal100g,
      protein: foods.protein100g,
      carbs: foods.carbs100g,
      fat: foods.fat100g,
    })
    .from(sharedMealItems)
    .innerJoin(foods, eq(foods.id, sharedMealItems.foodId))
    .where(
      inArray(
        sharedMealItems.sharedMealId,
        meals.map((m) => m.id),
      ),
    )
    .orderBy(asc(sharedMealItems.position));
  return meals.map((m) => ({
    id: m.id,
    fromFirstName: householdFirstName(m.fromName, m.fromEmail),
    date: m.date,
    meal: m.meal as Meal,
    createdAt: m.createdAt.toISOString(),
    expiresAt: m.expiresAt.toISOString(),
    items: items
      .filter((i) => i.sharedMealId === m.id)
      .map((i) => ({
        id: i.id,
        foodId: i.foodId,
        foodName: i.foodName,
        source: i.source as SharedMealSuggestion['items'][number]['source'],
        grams: i.grams,
        unit: i.unit,
        unitCount: i.unitCount,
        per100g: {
          kcal: i.kcal ?? 0,
          protein: i.protein ?? 0,
          carbs: i.carbs ?? 0,
          fat: i.fat ?? 0,
        },
      })),
  }));
}

/**
 * The receiver saves their own portion of a suggestion into their own diary (addEntries, so
 * nutrition is computed on the server). The suggestion is used up afterwards.
 */
export async function acceptShare(
  db: AppDb,
  userId: string,
  id: string,
  input: AcceptSharedMealInput,
  now = new Date(),
): Promise<DiaryEntry[]> {
  // Claim first, so a double tap cannot log the meal twice.
  const claimed = await db
    .update(sharedMeals)
    .set({ claimedAt: now })
    .where(
      and(
        eq(sharedMeals.id, id),
        eq(sharedMeals.toUserId, userId),
        gt(sharedMeals.expiresAt, now),
        or(
          isNull(sharedMeals.claimedAt),
          lte(sharedMeals.claimedAt, new Date(now.getTime() - CLAIM_TIMEOUT_MS)),
        ),
      ),
    )
    .returning({ id: sharedMeals.id });
  if (claimed.length === 0) throw SHARE_NOT_FOUND();

  try {
    const items = await db
      .select({
        id: sharedMealItems.id,
        foodId: sharedMealItems.foodId,
      })
      .from(sharedMealItems)
      .where(eq(sharedMealItems.sharedMealId, id));
    const foodByItem = new Map(items.map((i) => [i.id, i.foodId]));
    if (input.items.some((i) => !foodByItem.has(i.itemId))) {
      throw new HouseholdError(400, 'VALIDATION_FAILED', 'Varen hører ikke til forslaget.');
    }
    const entries = await addEntries(db, userId, {
      date: input.date,
      meal: input.meal,
      items: input.items.map((i) => ({
        foodId: foodByItem.get(i.itemId) as string,
        grams: i.grams,
        unit: i.unit ?? null,
        unitCount: i.unitCount ?? null,
        logSource: 'repeat' as const,
      })),
    });
    await db.delete(sharedMeals).where(eq(sharedMeals.id, id));
    return entries;
  } catch (err) {
    await db.update(sharedMeals).set({ claimedAt: null }).where(eq(sharedMeals.id, id));
    throw err;
  }
}

/** "Nej tak" (receiver) or withdrawing a suggestion (sender). Only the two parties can. */
export async function deleteShare(db: AppDb, userId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(sharedMeals)
    .where(
      and(
        eq(sharedMeals.id, id),
        or(eq(sharedMeals.toUserId, userId), eq(sharedMeals.fromUserId, userId)),
      ),
    )
    .returning({ id: sharedMeals.id });
  if (deleted.length === 0) throw SHARE_NOT_FOUND();
}

/** Cron: removes expired invitation links and suggestions, and households nobody is in. */
export async function purgeExpiredHouseholdData(
  db: AppDb,
  now = new Date(),
): Promise<{ expiredInvitations: number; expiredSharedMeals: number; emptyHouseholds: number }> {
  const invitations = await db
    .delete(householdInvitations)
    .where(lte(householdInvitations.expiresAt, now))
    .returning({ id: householdInvitations.id });
  const shares = await db
    .delete(sharedMeals)
    .where(lte(sharedMeals.expiresAt, now))
    .returning({ id: sharedMeals.id });
  // A household is left empty (or with one member) when accounts are deleted.
  const lonely = await db
    .select({ id: householdMembers.householdId })
    .from(householdMembers)
    .groupBy(householdMembers.householdId)
    .having(sql`count(*) < 2`);
  const empty = await db
    .delete(households)
    .where(
      or(
        sql`not exists (select 1 from ${householdMembers} where ${householdMembers.householdId} = ${households.id})`,
        lonely.length
          ? inArray(
              households.id,
              lonely.map((l) => l.id),
            )
          : sql`false`,
      ),
    )
    .returning({ id: households.id });
  return {
    expiredInvitations: invitations.length,
    expiredSharedMeals: shares.length,
    emptyHouseholds: empty.length,
  };
}
