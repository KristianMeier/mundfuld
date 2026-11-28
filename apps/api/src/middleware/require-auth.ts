import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { apiError, needsConsent } from '@mundfuld/shared';
import type { Auth } from '../auth.js';

export type AuthedLocals = { userId: string; isDemo: boolean; hasConsent: boolean };

export type RequireAuthOptions = {
  /**
   * Let users without consent through (the consent endpoint, export and account deletion).
   * Everything else answers 403 CONSENT_REQUIRED until a Google/Apple user has accepted.
   */
  allowWithoutConsent?: boolean;
};

export const CONSENT_REQUIRED_MESSAGE =
  'Du skal give samtykke og bekræfte, at du er mindst 18 år, før du kan bruge Mundfuld.';

/**
 * Rejects requests without a valid session with 401. On success the user id is in
 * `res.locals.userId` – routes must always take the user from here, never from the body.
 */
export function requireAuth(getAuth: () => Auth, opts: RequireAuthOptions = {}): RequestHandler {
  return async (req, res, next) => {
    const session = await getAuth().api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) {
      res.status(401).json(apiError('UNAUTHORIZED', 'Du skal være logget ind.'));
      return;
    }
    const user = session.user as typeof session.user & {
      isDemo?: boolean | null;
      demoExpiresAt?: Date | string | null;
      healthDataConsentAt?: Date | string | null;
      adultConfirmedAt?: Date | string | null;
    };
    // A demo user is gone after 24 h even if the daily cleanup cron has not run yet.
    if (user.isDemo && user.demoExpiresAt && new Date(user.demoExpiresAt).getTime() <= Date.now()) {
      res
        .status(401)
        .json(apiError('DEMO_EXPIRED', 'Demoen er udløbet. Start en ny, eller opret en konto.'));
      return;
    }
    const hasConsent = !needsConsent(user);
    res.locals['userId'] = session.user.id;
    res.locals['isDemo'] = user.isDemo === true;
    res.locals['hasConsent'] = hasConsent;
    if (!hasConsent && !opts.allowWithoutConsent) {
      res.status(403).json(apiError('CONSENT_REQUIRED', CONSENT_REQUIRED_MESSAGE));
      return;
    }
    next();
  };
}

/** For routers mounted with `allowWithoutConsent`: gate the routes that still need consent. */
export const requireConsent: RequestHandler = (_req, res, next) => {
  if (res.locals['hasConsent'] !== true) {
    res.status(403).json(apiError('CONSENT_REQUIRED', CONSENT_REQUIRED_MESSAGE));
    return;
  }
  next();
};

export function userIdOf(locals: Record<string, unknown>): string {
  const id = locals['userId'];
  if (typeof id !== 'string') throw new Error('requireAuth must run before this route');
  return id;
}

export function isDemoOf(locals: Record<string, unknown>): boolean {
  return locals['isDemo'] === true;
}
