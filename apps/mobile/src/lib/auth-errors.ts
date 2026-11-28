import { da } from '@/i18n/da';

/** What Better Auth's client returns as `error` (status + optional code/message). */
export type AuthErrorLike = {
  status?: number;
  code?: string | undefined;
  message?: string | undefined;
};

/** Maps Better Auth errors to Danish messages – same mapping as the web (auth.service.ts). */
export function authErrorMessage(err: AuthErrorLike | null | undefined): string {
  if (!err) return da.common.genericError;
  if (err.status === 0) return da.common.networkError;
  if (err.status === 429) return da.auth.errors.tooMany;
  switch (err.code) {
    case 'CONSENT_REQUIRED':
      return da.auth.errors.consentRequired;
    case 'ADULT_REQUIRED':
      return da.auth.errors.adultRequired;
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return da.auth.errors.userExists;
    case 'INVALID_EMAIL_OR_PASSWORD':
      return da.auth.errors.invalidLogin;
    case 'PASSWORD_TOO_SHORT':
      return da.auth.errors.passwordShort;
    case 'INVALID_EMAIL':
      return da.auth.errors.email;
    default:
      if (err.status === 401) return da.auth.errors.invalidLogin;
      if (err.status === 422) return da.auth.errors.userExists;
      return da.common.genericError;
  }
}

/**
 * Danish message for a failed Google/Apple ID-token sign-in. Better Auth answers 401
 * OAUTH_LINK_ERROR with the reason as message ("account not linked" when the email belongs
 * to an account it may not link to); 403 for a rejected link (demo users).
 */
export function socialErrorMessage(err: AuthErrorLike | null | undefined): string {
  if (err?.status === 0) return da.common.networkError;
  if (err?.status === 429) return da.auth.errors.tooMany;
  if (err?.message === 'account not linked') return da.auth.errors.accountNotLinked;
  return da.auth.errors.socialFailed;
}

/** Client-side checks before sign-up/sign-in (the server checks again). */
export const MIN_PASSWORD_LENGTH = 10;

export function looksLikeEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}
