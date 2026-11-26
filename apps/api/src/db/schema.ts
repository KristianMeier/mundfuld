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
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Food data (M1), auth + profile + weight (M2). Diary tables arrive in M3.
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
// Profile and goals (SPEC.md F2). Health-data consent lives on users (set at sign-up).
// ---------------------------------------------------------------------------

export const profiles = pgTable(
  'profiles',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    sex: text('sex').notNull(),
    birthYear: integer('birth_year').notNull(),
    heightCm: numeric('height_cm', { mode: 'number' }).notNull(),
    activityFactor: numeric('activity_factor', { mode: 'number' }).notNull(),
    goal: text('goal').notNull(),
    paceKgPerWeek: numeric('pace_kg_per_week', { mode: 'number' }).notNull(),
    kcalTarget: integer('kcal_target').notNull(),
    proteinGTarget: integer('protein_g_target').notNull(),
    carbsGTarget: integer('carbs_g_target').notNull(),
    fatGTarget: integer('fat_g_target').notNull(),
    autoSendTranscript: boolean('auto_send_transcript').default(false).notNull(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', tz)
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    check('profiles_sex_ck', sql`${t.sex} in ('male', 'female', 'other')`),
    check('profiles_goal_ck', sql`${t.goal} in ('lose', 'maintain', 'gain')`),
    check('profiles_pace_ck', sql`${t.paceKgPerWeek} between 0 and 0.5`),
  ],
);

/** One weight per user per local date; a new value overwrites (SPEC.md F9). */
export const weightLogs = pgTable(
  'weight_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    weightKg: numeric('weight_kg', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', tz).defaultNow().notNull(),
  },
  (t) => [
    unique('weight_logs_user_date_uq').on(t.userId, t.date),
    check('weight_logs_weight_ck', sql`${t.weightKg} > 0 and ${t.weightKg} < 500`),
  ],
);
