import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import { toNodeHandler } from 'better-auth/node';
import { type Auth, createAuth } from './auth.js';
import { getDb } from './db/client.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requireAuth } from './middleware/require-auth.js';
import { diaryRouter } from './routes/diary.js';
import { favoritesRouter, foodsRouter } from './routes/foods.js';
import { healthRouter } from './routes/health.js';
import { historyRouter } from './routes/history.js';
import { meRouter } from './routes/me.js';
import { logRouter } from './routes/log.js';
import { profileRouter } from './routes/profile.js';
import { cronRouter } from './routes/cron.js';
import { demoRouter } from './routes/demo.js';
import { savedMealsRouter } from './routes/saved-meals.js';
import { recipesRouter } from './routes/recipes.js';
import { enabledProviders } from './services/social-auth.js';
import { activitiesRouter } from './routes/activities.js';
import { placesRouter } from './routes/places.js';
import { suggestionsRouter } from './routes/suggestions.js';
import { dietGuidelinesRouter } from './routes/diet-guidelines.js';
import { type HouseholdLimits, householdRouter } from './routes/household.js';
import { type FoodParser, parserFromEnv } from './services/claude.js';
import type { AppDb } from './services/food-search.js';
import { DEFAULT_AI_DAILY_LIMIT } from './services/log-parse.js';
import { DEFAULT_DEMO_AI_LIMIT } from '@mundfuld/shared';
import { type OffClient, offClientFromEnv } from './services/off.js';
import { type Transcriber, transcriberFromEnv } from './services/scribe.js';

export type AppDeps = {
  /** Lazily returns the database, so routes that don't need it work without DATABASE_URL. */
  db: () => AppDb;
  /** Lazily returns Better Auth bound to the same database. */
  auth: () => Auth;
  /** Lazily returns the food parser (Claude, or the fake with MOCK_AI=true). */
  parser: () => FoodParser;
  /** Lazily returns speech-to-text (ElevenLabs Scribe, or the fake with MOCK_AI=true). */
  transcriber: () => Transcriber;
  /** Lazily returns the Open Food Facts client (default: from env). Tests pass a fixture fake. */
  off?: () => OffClient;
  /** AI parses per user per rolling 24 h (env AI_DAILY_LIMIT). */
  aiDailyLimit: number;
  /** Burst limit on /api/log per user per minute (default 10). */
  aiPerMinuteLimit?: number;
  /** AI parses per demo user (env DEMO_AI_LIMIT, default 10). A demo user lives 24 h. */
  demoAiLimit?: number;
  /** POST /api/demo/start per IP per hour (default 5). */
  demoPerIpPerHour?: number;
  /** Demo users created per hour across everyone (default 200). */
  demoMaxPerHour?: number;
  /** Vercel Cron secret (env CRON_SECRET). Unset = cron endpoints refuse every request. */
  cronSecret?: () => string | undefined;
  /** Rate limits on household invitations and sharing (beta "household"). */
  household?: HouseholdLimits;
};

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function lazy<T>(make: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= make());
}

export function defaultDeps(): AppDeps {
  const db = getDb;
  return {
    db,
    auth: lazy(() => createAuth(db())),
    parser: lazy(() => parserFromEnv()),
    transcriber: lazy(() => transcriberFromEnv()),
    off: lazy(() => offClientFromEnv()),
    aiDailyLimit: positiveInt(process.env['AI_DAILY_LIMIT'], DEFAULT_AI_DAILY_LIMIT),
    demoAiLimit: positiveInt(process.env['DEMO_AI_LIMIT'], DEFAULT_DEMO_AI_LIMIT),
    cronSecret: () => process.env['CRON_SECRET'],
  };
}

/**
 * Builds the Express app. Kept free of `listen()` so it can be used by
 * tests (supertest), the local dev server and the Vercel Function alike.
 */
export function createApp(deps: AppDeps = defaultDeps()): Express {
  const app = express();

  app.disable('x-powered-by');
  // Vercel sits in front of the function as a proxy.
  app.set('trust proxy', 1);
  app.use(helmet());

  // Better Auth must be mounted before express.json() (it reads the raw body itself).
  const authHandler = lazy(() => toNodeHandler(deps.auth()));
  const handleAuth: RequestHandler = (req, res) => authHandler()(req, res);
  app.all('/api/auth/*splat', handleAuth);

  app.use(express.json({ limit: '1mb' }));

  const authed = requireAuth(deps.auth);
  const api = express.Router();
  api.use('/health', healthRouter);
  // Public: which "Fortsæt med Google/Apple" buttons the clients should show.
  api.get('/auth-providers', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(enabledProviders(deps.auth().options.socialProviders));
  });
  api.use(
    '/demo',
    demoRouter(deps.db, deps.auth, {
      ...(deps.demoPerIpPerHour ? { perIpPerHour: deps.demoPerIpPerHour } : {}),
      ...(deps.demoMaxPerHour ? { maxPerHour: deps.demoMaxPerHour } : {}),
    }),
  );
  api.use('/cron', cronRouter(deps.db, deps.cronSecret ?? (() => process.env['CRON_SECRET'])));
  api.use('/profile', authed, profileRouter(deps.db));
  api.use('/foods', authed, foodsRouter(deps.db, deps.off ?? lazy(() => offClientFromEnv())));
  api.use('/favorites', authed, favoritesRouter(deps.db));
  api.use('/diary', authed, diaryRouter(deps.db));
  api.use('/history', authed, historyRouter(deps.db));
  api.use('/saved-meals', authed, savedMealsRouter(deps.db));
  api.use('/activities', authed, activitiesRouter(deps.db));
  api.use('/places', authed, placesRouter(deps.db));
  api.use('/suggestions', authed, suggestionsRouter(deps.db));
  api.use('/diet-guidelines', authed, dietGuidelinesRouter(deps.db));
  api.use('/household', authed, householdRouter(deps.db, deps.household));
  // Export, delete and the consent endpoint must work before a Google/Apple user has consented.
  api.use(
    '/me',
    requireAuth(deps.auth, { allowWithoutConsent: true }),
    meRouter(deps.db, deps.auth),
  );
  api.use(
    '/log',
    authed,
    logRouter(deps.db, deps.parser, deps.transcriber, {
      daily: deps.aiDailyLimit,
      demo: deps.demoAiLimit ?? DEFAULT_DEMO_AI_LIMIT,
      ...(deps.aiPerMinuteLimit ? { perMinute: deps.aiPerMinuteLimit } : {}),
    }),
  );

  // Beta "recipes" (TODO 8.7): counts in the same AI limit as /log.
  api.use(
    '/recipes',
    authed,
    recipesRouter(deps.db, deps.parser, {
      daily: deps.aiDailyLimit,
      demo: deps.demoAiLimit ?? DEFAULT_DEMO_AI_LIMIT,
      ...(deps.aiPerMinuteLimit ? { perMinute: deps.aiPerMinuteLimit } : {}),
    }),
  );

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
