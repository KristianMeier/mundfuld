import * as z from 'zod/mini';

/**
 * Error codes are English and stable; `message` is Danish and shown to the user.
 * Extend this list as new failure cases appear (see SPEC.md section 8).
 */
export const ErrorCode = z.enum([
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'INCOMPLETE_NUTRITION',
  'ALREADY_SAVED',
  'RATE_LIMITED',
  'NO_ITEMS_FOUND',
  'AI_TIMEOUT',
  'AI_FAILED',
  'AI_BAD_OUTPUT',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_AUDIO',
  'AUDIO_TOO_LONG',
  'EMPTY_TRANSCRIPT',
  'ALREADY_PARSED',
  'TRANSCRIPT_EXPIRED',
  'UNSUPPORTED_IMAGE',
  'INVALID_BARCODE',
  'OFF_BUSY',
  'OFF_UNAVAILABLE',
  'DEMO_BUSY',
  'DEMO_EXPIRED',
  'CONSENT_REQUIRED',
  'EMPTY_MEAL',
  'TOO_MANY',
  'ALREADY_IN_HOUSEHOLD',
  'HOUSEHOLD_FULL',
  'INVITATION_INVALID',
  'INTERNAL_ERROR',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ApiErrorBody = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string().check(z.minLength(1)),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;

export function apiError(code: ErrorCode, message: string): ApiErrorBody {
  return { error: { code, message } };
}
