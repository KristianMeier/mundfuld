import { asc, eq, inArray, or } from 'drizzle-orm';
import { type DataSourcesResponse, EXPORT_FORMAT_VERSION, type UserExport } from '@mundfuld/shared';
import {
  accounts,
  activities,
  aiRequests,
  dataSources,
  diaryEntries,
  favorites,
  foods,
  places,
  householdInvitations,
  householdMembers,
  profiles,
  savedMealItems,
  savedMeals,
  sessions,
  sharedMealItems,
  sharedMeals,
  users,
} from '../db/schema.js';
import type { AppDb } from './food-search.js';

const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * Everything Mundfuld stores about one user (SPEC.md F11, GDPR access/portability).
 * Columns are picked explicitly: password hashes, session tokens and OAuth tokens are never
 * selected, so they cannot leak by accident when new columns appear.
 */
export async function exportUserData(db: AppDb, userId: string): Promise<UserExport | null> {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      emailVerified: users.emailVerified,
      image: users.image,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      isDemo: users.isDemo,
      demoExpiresAt: users.demoExpiresAt,
      healthDataConsentAt: users.healthDataConsentAt,
      adultConfirmedAt: users.adultConfirmedAt,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) return null;

  const [
    accountRows,
    sessionRows,
    profileRows,
    entryRows,
    favoriteRows,
    aiRows,
    mealRows,
    itemRows,
    activityRows,
    placeRows,
    memberRows,
    invitationRows,
    shareRows,
  ] = await Promise.all([
    db
      .select({
        providerId: accounts.providerId,
        createdAt: accounts.createdAt,
        updatedAt: accounts.updatedAt,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId))
      .orderBy(asc(accounts.createdAt)),
    db
      .select({
        createdAt: sessions.createdAt,
        updatedAt: sessions.updatedAt,
        expiresAt: sessions.expiresAt,
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
      })
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(asc(sessions.createdAt)),
    db
      .select({
        kcalTarget: profiles.kcalTarget,
        proteinGTarget: profiles.proteinGTarget,
        autoSendTranscript: profiles.autoSendTranscript,
        betaFeatures: profiles.betaFeatures,
        createdAt: profiles.createdAt,
        updatedAt: profiles.updatedAt,
      })
      .from(profiles)
      .where(eq(profiles.userId, userId)),
    db
      .select({
        id: diaryEntries.id,
        date: diaryEntries.date,
        meal: diaryEntries.meal,
        foodId: diaryEntries.foodId,
        foodName: foods.nameDa,
        foodSource: foods.source,
        grams: diaryEntries.grams,
        unit: diaryEntries.unit,
        unitCount: diaryEntries.unitCount,
        kcal: diaryEntries.kcal,
        proteinG: diaryEntries.proteinG,
        carbsG: diaryEntries.carbsG,
        fatG: diaryEntries.fatG,
        logSource: diaryEntries.logSource,
        aiRequestId: diaryEntries.aiRequestId,
        placeId: diaryEntries.placeId,
        createdAt: diaryEntries.createdAt,
      })
      .from(diaryEntries)
      .innerJoin(foods, eq(foods.id, diaryEntries.foodId))
      .where(eq(diaryEntries.userId, userId))
      .orderBy(asc(diaryEntries.date), asc(diaryEntries.createdAt)),
    db
      .select({
        foodId: favorites.foodId,
        foodName: foods.nameDa,
        createdAt: favorites.createdAt,
      })
      .from(favorites)
      .innerJoin(foods, eq(foods.id, favorites.foodId))
      .where(eq(favorites.userId, userId))
      .orderBy(asc(favorites.createdAt)),
    db
      .select({
        id: aiRequests.id,
        inputModes: aiRequests.inputModes,
        transcript: aiRequests.transcript,
        model: aiRequests.model,
        inputTokens: aiRequests.inputTokens,
        outputTokens: aiRequests.outputTokens,
        scribeSeconds: aiRequests.scribeSeconds,
        latencyMs: aiRequests.latencyMs,
        status: aiRequests.status,
        errorCode: aiRequests.errorCode,
        createdAt: aiRequests.createdAt,
      })
      .from(aiRequests)
      .where(eq(aiRequests.userId, userId))
      .orderBy(asc(aiRequests.createdAt)),
    db
      .select({ id: savedMeals.id, name: savedMeals.name, createdAt: savedMeals.createdAt })
      .from(savedMeals)
      .where(eq(savedMeals.userId, userId))
      .orderBy(asc(savedMeals.createdAt)),
    db
      .select({
        savedMealId: savedMealItems.savedMealId,
        foodId: savedMealItems.foodId,
        foodName: foods.nameDa,
        grams: savedMealItems.grams,
        unit: savedMealItems.unit,
        unitCount: savedMealItems.unitCount,
      })
      .from(savedMealItems)
      .innerJoin(savedMeals, eq(savedMeals.id, savedMealItems.savedMealId))
      .innerJoin(foods, eq(foods.id, savedMealItems.foodId))
      .where(eq(savedMeals.userId, userId))
      .orderBy(asc(savedMealItems.position)),
    db
      .select({
        id: activities.id,
        date: activities.date,
        startedAt: activities.startedAt,
        sport: activities.sport,
        durationS: activities.durationS,
        kcal: activities.kcal,
        source: activities.source,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .where(eq(activities.userId, userId))
      .orderBy(asc(activities.startedAt)),
    db
      .select({
        id: places.id,
        name: places.name,
        lastUsedAt: places.lastUsedAt,
        createdAt: places.createdAt,
      })
      .from(places)
      .where(eq(places.userId, userId))
      .orderBy(asc(places.createdAt)),
    db
      .select({ householdId: householdMembers.householdId, joinedAt: householdMembers.joinedAt })
      .from(householdMembers)
      .where(eq(householdMembers.userId, userId)),
    db
      .select({
        id: householdInvitations.id,
        createdAt: householdInvitations.createdAt,
        expiresAt: householdInvitations.expiresAt,
      })
      .from(householdInvitations)
      .where(eq(householdInvitations.inviterId, userId))
      .orderBy(asc(householdInvitations.createdAt)),
    // Never the other party's id or name: only which way the meal went.
    db
      .select({
        id: sharedMeals.id,
        fromUserId: sharedMeals.fromUserId,
        date: sharedMeals.date,
        meal: sharedMeals.meal,
        createdAt: sharedMeals.createdAt,
        expiresAt: sharedMeals.expiresAt,
      })
      .from(sharedMeals)
      .where(or(eq(sharedMeals.fromUserId, userId), eq(sharedMeals.toUserId, userId)))
      .orderBy(asc(sharedMeals.createdAt)),
  ]);
  const shareItemRows = shareRows.length
    ? await db
        .select({
          sharedMealId: sharedMealItems.sharedMealId,
          foodId: sharedMealItems.foodId,
          foodName: foods.nameDa,
          grams: sharedMealItems.grams,
          unit: sharedMealItems.unit,
          unitCount: sharedMealItems.unitCount,
        })
        .from(sharedMealItems)
        .innerJoin(foods, eq(foods.id, sharedMealItems.foodId))
        .where(
          inArray(
            sharedMealItems.sharedMealId,
            shareRows.map((s) => s.id),
          ),
        )
        .orderBy(asc(sharedMealItems.position))
    : [];

  const profile = profileRows[0];
  return {
    format: 'mundfuld-export',
    version: EXPORT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    user: {
      ...user,
      createdAt: iso(user.createdAt),
      updatedAt: iso(user.updatedAt),
      demoExpiresAt: isoOrNull(user.demoExpiresAt),
      healthDataConsentAt: isoOrNull(user.healthDataConsentAt),
      adultConfirmedAt: isoOrNull(user.adultConfirmedAt),
    },
    accounts: accountRows.map((a) => ({
      providerId: a.providerId,
      createdAt: iso(a.createdAt),
      updatedAt: iso(a.updatedAt),
    })),
    sessions: sessionRows.map((s) => ({
      ...s,
      createdAt: iso(s.createdAt),
      updatedAt: iso(s.updatedAt),
      expiresAt: iso(s.expiresAt),
    })),
    profile: profile
      ? { ...profile, createdAt: iso(profile.createdAt), updatedAt: iso(profile.updatedAt) }
      : null,
    diaryEntries: entryRows.map((e) => ({ ...e, createdAt: iso(e.createdAt) })),
    favorites: favoriteRows.map((f) => ({ ...f, createdAt: iso(f.createdAt) })),
    savedMeals: mealRows.map((m) => ({
      id: m.id,
      name: m.name,
      createdAt: iso(m.createdAt),
      items: itemRows
        .filter((i) => i.savedMealId === m.id)
        .map(({ savedMealId: _id, ...item }) => item),
    })),
    activities: activityRows.map((a) => ({
      ...a,
      startedAt: iso(a.startedAt),
      createdAt: iso(a.createdAt),
    })),
    places: placeRows.map((pl) => ({
      ...pl,
      lastUsedAt: isoOrNull(pl.lastUsedAt),
      createdAt: iso(pl.createdAt),
    })),
    household: memberRows[0]
      ? { householdId: memberRows[0].householdId, joinedAt: iso(memberRows[0].joinedAt) }
      : null,
    householdInvitations: invitationRows.map((i) => ({
      id: i.id,
      createdAt: iso(i.createdAt),
      expiresAt: iso(i.expiresAt),
    })),
    sharedMeals: shareRows.map((s) => ({
      id: s.id,
      direction: s.fromUserId === userId ? ('sent' as const) : ('received' as const),
      date: s.date,
      meal: s.meal,
      createdAt: iso(s.createdAt),
      expiresAt: iso(s.expiresAt),
      items: shareItemRows
        .filter((i) => i.sharedMealId === s.id)
        .map(({ sharedMealId: _id, ...item }) => item),
    })),
    aiRequests: aiRows.map((r) => ({ ...r, createdAt: iso(r.createdAt) })),
  };
}

/**
 * Deletes the user row. Every table with user data references users with ON DELETE CASCADE
 * (sessions, accounts, profiles, diary_entries, favorites, saved_meals → saved_meal_items, activities, places, household_members, household_invitations,
 * shared_meals → shared_meal_items, ai_requests – checked by a test
 * against the real migrations), so one statement removes everything atomically.
 * Returns false if the user did not exist.
 */
export async function deleteUserData(db: AppDb, userId: string): Promise<boolean> {
  const deleted = await db.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
  // A household the user leaves behind with one (or no) member is dissolved by the daily cron
  // (purgeExpiredHouseholdData); the households row itself holds no personal data.
  return deleted.length > 0;
}

/** Imported dataset versions (data_sources), for "Kilder og licenser". */
export async function listDataSources(db: AppDb): Promise<DataSourcesResponse> {
  const rows = await db.select().from(dataSources).orderBy(asc(dataSources.name));
  return {
    sources: rows.map((r) => ({
      name: r.name,
      version: r.version,
      doi: r.doi,
      importedAt: iso(r.importedAt),
    })),
  };
}
