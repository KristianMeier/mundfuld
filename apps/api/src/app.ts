import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { healthRouter } from './routes/health.js';

/**
 * Builds the Express app. Kept free of `listen()` so it can be used by
 * tests (supertest), the local dev server and the Vercel Function alike.
 */
export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Vercel sits in front of the function as a proxy.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  api.use('/health', healthRouter);

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
