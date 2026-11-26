import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { apiError } from '@mundfuld/shared';
import type { Auth } from '../auth.js';

export type AuthedLocals = { userId: string };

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
    res.locals['userId'] = session.user.id;
    next();
  };
}

export function userIdOf(locals: Record<string, unknown>): string {
  const id = locals['userId'];
  if (typeof id !== 'string') throw new Error('requireAuth must run before this route');
  return id;
}
