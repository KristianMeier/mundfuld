import * as z from 'zod/mini';

/**
 * GET /api/auth-providers: which social logins the server has keys for. A provider without
 * its env vars is not registered with Better Auth, and the clients hide its button.
 */
export const AuthProviders = z.object({ google: z.boolean(), apple: z.boolean() });
export type AuthProviders = z.infer<typeof AuthProviders>;

export type SocialProvider = keyof AuthProviders;

/**
 * POST /api/me/consent: a user created through Google or Apple has not seen the sign-up form,
 * so they accept health-data processing and confirm being 18+ here before using the app.
 */
export const ConsentInput = z.object({
  healthDataConsent: z.literal(true),
  isAdult: z.literal(true),
});
export type ConsentInput = z.infer<typeof ConsentInput>;

/** The consent timestamps as get-session returns them (Better Auth additional fields). */
export type ConsentFields = {
  healthDataConsentAt?: string | Date | null | undefined;
  adultConfirmedAt?: string | Date | null | undefined;
};

/** True when the user still has to accept the consent screen (SPEC.md section 11). */
export function needsConsent(user: ConsentFields): boolean {
  return !user.healthDataConsentAt || !user.adultConfirmedAt;
}
