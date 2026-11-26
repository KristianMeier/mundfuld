import { Router } from 'express';
import type { HealthResponse } from '@mundfuld/shared';
import { API_VERSION } from '../version.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const body: HealthResponse = {
    status: 'ok',
    service: 'mundfuld-api',
    version: API_VERSION,
    time: new Date().toISOString(),
  };
  res.set('Cache-Control', 'no-store').json(body);
});
