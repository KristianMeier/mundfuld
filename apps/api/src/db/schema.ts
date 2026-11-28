import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Food data (M1), auth + profile (M2), diary + favorites (M3).
 * Fuzzy search indexes use f_unaccent() from migration 0000 (unaccent() itself is not IMMUTABLE).
 */

const nutrient = (name: string) => numeric(name, { mode: 'number' });

export const foods = pgTable(
  'foods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    source: text('source').notNull(),
    sourceId: text('source_id').notNull(),
    nameDa: text('name_da').notNull(),
    nameEn: text('name_en'),
    brand: text('brand'),
    category: text('category'),
    kcal100g: nutrient('kcal_100g'),
    protein100g: nutrient('protein_100g'),
    carbs100g: nutrient('carbs_100g'),
    fat100g: nutrient('fat_100g'),
    fiber100g: nutrient('fiber_100g'),
    sugar100g: nutrient('sugar_100g'),
    salt100g: nutrient('salt_100g'),
    extra: jsonb('extra'),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('foods_source_source_id_uq').on(t.source, t.sourceId),
    check('foods_source_ck', sql`${t.source} in ('fcdb', 'off', 'custom')`),
    index('foods_name_da_trgm_idx').using('gin', sql`f_unaccent(lower(${t.nameDa})) gin_trgm_ops`),
  ],
);

export const foodSynonyms = pgTable(
  'food_synonyms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    foodId: uuid('food_id')
      .notNull()
      .references(() => foods.id, { onDelete: 'cascade' }),
    synonym: text('synonym').notNull(),
  },
  (t) => [
    unique('food_synonyms_food_synonym_uq').on(t.foodId, t.synonym),
    index('food_synonyms_trgm_idx').using('gin', sql`f_unaccent(lower(${t.synonym})) gin_trgm_ops`),
  ],
);

/** Danish household units. food_id null = generic unit (e.g. 'spsk' = 15 g). */
export const portionUnits = pgTable(
  'portion_units',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    foodId: uuid('food_id').references(() => foods.id, { onDelete: 'cascade' }),
    unit: text('unit').notNull(),
    grams: numeric('grams', { mode: 'number' }).notNull(),
  },
  (t) => [
    unique('portion_units_food_unit_uq').on(t.foodId, t.unit).nullsNotDistinct(),
    check('portion_units_grams_ck', sql`${t.grams} > 0`),
  ],
);

/** Which version of each external dataset is imported (shown as "Data fra FCDB v6.1"). */
export const dataSources = pgTable('data_sources', {
  name: text('name').primaryKey(),
  version: text('version').notNull(),
  doi: text('doi'),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Auth (Better Auth, generated with `npx auth generate` and moved here; timestamps made
// timezone-aware). Table names are plural (usePlural: true). Ids are Better Auth strings.
// ---------------------------------------------------------------------------

const tz = { withTimezone: true } as const;

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', tz)
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  isDemo: boolean('is_demo').default(false).notNull(),
  demoExpiresAt: timestamp('demo_expires_at', tz),
  /** Explicit consent to processing health data (SPEC.md section 11), set at sign-up. */
  healthDataConsentAt: timestamp('health_data_consent_at', tz),
  /** User confirmed being 18+, set at sign-up. */
  adultConfirmedAt: timestamp('adult_confirmed_at', tz),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', tz).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', tz)
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', tz),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', tz),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', tz)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index('accounts_user_id_idx').on(t.userId)],
);

export const verifications = pgTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', tz).notNull(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', tz)
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

// ---------------------------------------------------------------------------
// Profile: optional, user-chosen targets only. Mundfuld never asks for weight,
// height or age. Health-data consent lives on users (set at sign-up).
// ---------------------------------------------------------------------------

export const profiles = pgTable(
  'profiles',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    kcalTarget: integer('kcal_target'),
    proteinGTarget: integer('protein_g_target'),
    autoSendTranscript: boolean('auto_send_transcript').default(false).notNull(),
    /** Switched-on beta features (keys from BETA_FEATURES in shared; unknown keys are ignored). */
    betaFeatures: text('beta_features')
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', tz)
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    check('profiles_kcal_target_ck', sql`${t.kcalTarget} between 1200 and 6000`),
    check('profiles_protein_target_ck', sql`${t.proteinGTarget} between 20 and 400`),
  ],
);

// ---------------------------------------------------------------------------
// Diary (SPEC.md F3/F8). Nutrition is snapshotted at save time so later changes in
// foods (e.g. a new FCDB version) never rewrite history.
// ---------------------------------------------------------------------------

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const LOG_SOURCES = [
  'voice',
  'photo',
  'photo_voice',
  'text',
  'search',
  'barcode',
  'repeat',
] as const;

// ---------------------------------------------------------------------------
// AI observability (SPEC.md 7). NEVER stores images or audio. transcript holds the user's text
// (or the speech transcript from M5) and is deleted after 30 days by a cron (M10).
// ---------------------------------------------------------------------------

/** 'pending' = slot reserved before calling Claude (rate limit), updated afterwards. */
export const AI_REQUEST_STATUSES = ['pending', 'ok', 'no_items', 'error'] as const;

export const aiRequests = pgTable(
  'ai_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    inputModes: text('input_modes').array().notNull(),
    transcript: text('transcript'),
    model: text('model').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    scribeSeconds: numeric('scribe_seconds', { mode: 'number' }),
    latencyMs: integer('latency_ms').notNull(),
    status: text('status').notNull(),
    errorCode: text('error_code'),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  },
  (t) => [
    index('ai_requests_user_created_idx').on(t.userId, t.createdAt),
    check(
      'ai_requests_status_ck',
      sql`${t.status} in ('pending', 'transcribed', 'ok', 'no_items', 'error')`,
    ),
  ],
);

export const diaryEntries = pgTable(
  'diary_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The user's local calendar date. */
    date: date('date', { mode: 'string' }).notNull(),
    meal: text('meal').notNull(),
    foodId: uuid('food_id')
      .notNull()
      .references(() => foods.id, { onDelete: 'restrict' }),
    grams: numeric('grams', { mode: 'number' }).notNull(),
    unit: text('unit'),
    unitCount: numeric('unit_count', { mode: 'number' }),
    kcal: numeric('kcal', { mode: 'number' }).notNull(),
    proteinG: numeric('protein_g', { mode: 'number' }).notNull(),
    carbsG: numeric('carbs_g', { mode: 'number' }).notNull(),
    fatG: numeric('fat_g', { mode: 'number' }).notNull(),
    logSource: text('log_source').notNull(),
    /** Set when the entry came from an AI parse (review screen, M4). */
    aiRequestId: uuid('ai_request_id').references(() => aiRequests.id, { onDelete: 'set null' }),
    /** Beta "canteen": the saved place (canteen) the entry was logged at, if any. */
    placeId: uuid('place_id').references(() => places.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  },
  (t) => [
    index('diary_entries_user_date_idx').on(t.userId, t.date),
    index('diary_entries_place_idx').on(t.placeId),
    check('diary_entries_meal_ck', sql`${t.meal} in ('breakfast', 'lunch', 'dinner', 'snack')`),
    check(
      'diary_entries_log_source_ck',
      sql`${t.logSource} in ('voice', 'photo', 'photo_voice', 'text', 'search', 'barcode', 'repeat')`,
    ),
    check('diary_entries_grams_ck', sql`${t.grams} > 0 and ${t.grams} <= 5000`),
  ],
);

export const favorites = pgTable(
  'favorites',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    foodId: uuid('food_id')
      .notNull()
      .references(() => foods.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.foodId] })],
);

// ---------------------------------------------------------------------------
// Saved meals (SPEC.md F8, M9): a named list of foods and amounts. No nutrition is stored –
// logging a saved meal computes it from the current food data, like any other new entry.
// ---------------------------------------------------------------------------

export const savedMeals = pgTable(
  'saved_meals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  },
  (t) => [
    index('saved_meals_user_idx').on(t.userId),
    check('saved_meals_name_ck', sql`char_length(${t.name}) between 1 and 60`),
  ],
);

export const savedMealItems = pgTable(
  'saved_meal_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    savedMealId: uuid('saved_meal_id')
      .notNull()
      .references(() => savedMeals.id, { onDelete: 'cascade' }),
    foodId: uuid('food_id')
      .notNull()
      .references(() => foods.id, { onDelete: 'restrict' }),
    grams: numeric('grams', { mode: 'number' }).notNull(),
    unit: text('unit'),
    unitCount: numeric('unit_count', { mode: 'number' }),
    /** Keeps the order of the diary meal it was saved from. */
    position: integer('position').notNull().default(0),
  },
  (t) => [
    index('saved_meal_items_meal_idx').on(t.savedMealId),
    check('saved_meal_items_grams_ck', sql`${t.grams} > 0 and ${t.grams} <= 5000`),
  ],
);

// ---------------------------------------------------------------------------
// Activities (beta "garmin", SPEC.md 15.1). Only the summary the device parsed from a .FIT file
// (or the demo plan) – never GPS tracks or heart rate. kcal is what the file says, or null.
// ---------------------------------------------------------------------------

export const ACTIVITY_SOURCES = ['fit', 'demo'] as const;

export const activities = pgTable(
  'activities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The user's local calendar date the activity started on. */
    date: date('date', { mode: 'string' }).notNull(),
    /** FIT session start_time (UTC). Dedupe key: the same file cannot be added twice. */
    startedAt: timestamp('started_at', tz).notNull(),
    sport: text('sport').notNull(),
    durationS: integer('duration_s').notNull(),
    kcal: integer('kcal'),
    source: text('source').notNull(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  },
  (t) => [
    unique('activities_user_started_uq').on(t.userId, t.startedAt),
    index('activities_user_date_idx').on(t.userId, t.date),
    check('activities_source_ck', sql`${t.source} in ('fit', 'demo')`),
    check('activities_duration_ck', sql`${t.durationS} between 1 and 172800`),
    check('activities_kcal_ck', sql`${t.kcal} between 0 and 15000`),
    check('activities_sport_ck', sql`char_length(${t.sport}) between 1 and 40`),
  ],
);

// ---------------------------------------------------------------------------
// Places (beta "canteen", TODO 8.8): a canteen the user saved by name. Entries logged there
// carry place_id, so "Seneste" can show that place's foods first next time.
// ---------------------------------------------------------------------------

export const places = pgTable(
  'places',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Last time entries were saved with this place (newest first in the list). */
    lastUsedAt: timestamp('last_used_at', tz),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  },
  (t) => [
    unique('places_user_name_uq').on(t.userId, t.name),
    check('places_name_ck', sql`char_length(${t.name}) between 1 and 60`),
  ],
);

// ---------------------------------------------------------------------------
// Households (beta "household", TODO 8.6 "Fælles aftensmad"). A household holds no personal
// data itself; members, invitations and shared meals reference users with ON DELETE CASCADE.
// A shared meal is only a suggestion: the receiver saves their own portion via addEntries.
// ---------------------------------------------------------------------------

export const households = pgTable('households', {
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', tz).defaultNow().notNull(),
});

/** user_id is the primary key: a user is in at most one household. */
export const householdMembers = pgTable(
  'household_members',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    householdId: uuid('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', tz).defaultNow().notNull(),
  },
  (t) => [index('household_members_household_idx').on(t.householdId)],
);

/**
 * Single-use invitation links. Only the SHA-256 of the token is stored, so a database leak
 * cannot be used to join a household. The row is deleted when the link is used.
 */
export const householdInvitations = pgTable(
  'household_invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    inviterId: text('inviter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', tz).notNull(),
  },
  (t) => [index('household_invitations_inviter_idx').on(t.inviterId)],
);

/** A meal one member suggested to another. Deleted when accepted, declined or expired. */
export const sharedMeals = pgTable(
  'shared_meals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromUserId: text('from_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toUserId: text('to_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    meal: text('meal').notNull(),
    /** Set while the receiver's accept is being saved (stops a double tap logging twice). */
    claimedAt: timestamp('claimed_at', tz),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', tz).notNull(),
  },
  (t) => [
    index('shared_meals_to_user_idx').on(t.toUserId, t.expiresAt),
    index('shared_meals_from_user_idx').on(t.fromUserId),
    check('shared_meals_meal_ck', sql`${t.meal} in ('breakfast', 'lunch', 'dinner', 'snack')`),
    check('shared_meals_not_self_ck', sql`${t.fromUserId} <> ${t.toUserId}`),
  ],
);

export const sharedMealItems = pgTable(
  'shared_meal_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sharedMealId: uuid('shared_meal_id')
      .notNull()
      .references(() => sharedMeals.id, { onDelete: 'cascade' }),
    foodId: uuid('food_id')
      .notNull()
      .references(() => foods.id, { onDelete: 'restrict' }),
    grams: numeric('grams', { mode: 'number' }).notNull(),
    unit: text('unit'),
    unitCount: numeric('unit_count', { mode: 'number' }),
    position: integer('position').notNull().default(0),
  },
  (t) => [
    index('shared_meal_items_meal_idx').on(t.sharedMealId),
    check('shared_meal_items_grams_ck', sql`${t.grams} > 0 and ${t.grams} <= 5000`),
  ],
);
