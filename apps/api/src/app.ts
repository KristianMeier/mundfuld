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
import { type FoodParser, parserFromEnv } from './services/claude.js';
import type { AppDb } from './services/food-search.js';
import { DEFAULT_AI_DAILY_LIMIT } from './services/log-parse.js';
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
};

function lazy<T>(make: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= make());
}

export function defaultDeps(): AppDeps {
  const db = getDb;
  const limit = Number(process.env['AI_DAILY_LIMIT']);
  return {
    db,
    auth: lazy(() => createAuth(db())),
    parser: lazy(() => parserFromEnv()),
    transcriber: lazy(() => transcriberFromEnv()),
    off: lazy(() => offClientFromEnv()),
    aiDailyLimit: Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_AI_DAILY_LIMIT,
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
  api.use('/profile', authed, profileRouter(deps.db));
  api.use('/foods', authed, foodsRouter(deps.db, deps.off ?? lazy(() => offClientFromEnv())));
  api.use('/favorites', authed, favoritesRouter(deps.db));
  api.use('/diary', authed, diaryRouter(deps.db));
  api.use('/history', authed, historyRouter(deps.db));
  api.use('/me', authed, meRouter(deps.db, deps.auth));
  api.use(
    '/log',
    authed,
    logRouter(deps.db, deps.parser, deps.transcriber, {
      daily: deps.aiDailyLimit,
      ...(deps.aiPerMinuteLimit ? { perMinute: deps.aiPerMinuteLimit } : {}),
    }),
  );

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
