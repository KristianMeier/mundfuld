import express, { type Express } from 'express';
import helmet from 'helmet';
import { getDb } from './db/client.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { foodsRouter } from './routes/foods.js';
import { healthRouter } from './routes/health.js';
import type { AppDb } from './services/food-search.js';

export type AppDeps = {
  /** Lazily returns the database, so routes that don't need it work without DATABASE_URL. */
  db: () => AppDb;
};

const defaultDeps: AppDeps = { db: getDb };

/**
 * Builds the Express app. Kept free of `listen()` so it can be used by
 * tests (supertest), the local dev server and the Vercel Function alike.
 */
export function createApp(deps: AppDeps = defaultDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  // Vercel sits in front of the function as a proxy.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  api.use('/health', healthRouter);
  api.use('/foods', foodsRouter(deps.db));

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
