import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { apiError } from '@mundfuld/shared';
import type { Auth } from '../auth.js';

export type AuthedLocals = { userId: string; isDemo: boolean };

/**
 * Rejects requests without a valid session with 401. On success the user id is in
 * `res.locals.userId` – routes must always take the user from here, never from the body.
 */
export function requireAuth(getAuth: () => Auth): RequestHandler {
  return async (req, res, next) => {
    const session = await getAuth().api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) {
      res.status(401).json(apiError('UNAUTHORIZED', 'Du skal være logget ind.'));
      return;
    }
    const user = session.user as typeof session.user & {
      isDemo?: boolean | null;
      demoExpiresAt?: Date | string | null;
    };
    // A demo user is gone after 24 h even if the daily cleanup cron has not run yet.
    if (user.isDemo && user.demoExpiresAt && new Date(user.demoExpiresAt).getTime() <= Date.now()) {
      res
        .status(401)
        .json(apiError('DEMO_EXPIRED', 'Demoen er udløbet. Start en ny, eller opret en konto.'));
      return;
    }
    res.locals['userId'] = session.user.id;
    res.locals['isDemo'] = user.isDemo === true;
    next();
  };
}

export function userIdOf(locals: Record<string, unknown>): string {
  const id = locals['userId'];
  if (typeof id !== 'string') throw new Error('requireAuth must run before this route');
  return id;
}

export function isDemoOf(locals: Record<string, unknown>): boolean {
  return locals['isDemo'] === true;
}
