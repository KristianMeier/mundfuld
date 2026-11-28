import * as z from 'zod/mini';

/** A demo user (F12) and all its data are deleted this long after it was created. */
export const DEMO_LIFETIME_HOURS = 24;
/** Days of seeded diary data, ending today (the visitor's local date). */
export const DEMO_SEED_DAYS = 14;
/** AI loggings per demo user (env DEMO_AI_LIMIT). The demo user lives 24 h, so this is per visit. */
export const DEFAULT_DEMO_AI_LIMIT = 10;

/** POST /api/demo/start body: the visitor's local date, so "today" in the demo is their today. */
export const DemoStartInput = z.object({
  localDate: z.optional(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))),
});
export type DemoStartInput = z.infer<typeof DemoStartInput>;

/** POST /api/demo/start response (the session cookie is set on the response). */
export const DemoStartResponse = z.object({
  user: z.object({ id: z.string(), name: z.string() }),
  expiresAt: z.string(),
  entries: z.number(),
});
export type DemoStartResponse = z.infer<typeof DemoStartResponse>;

/**
 * The shared demo login: typing "demo" / "demo" on the login screen starts a fresh demo user
 * (the same as "Prøv uden at oprette konto"). There is no account with these credentials, so
 * nobody shares data; app reviewers can use it as the review login.
 */
export const DEMO_LOGIN = { username: 'demo', password: 'demo' } as const;

export function isDemoLogin(username: string, password: string): boolean {
  return username.trim().toLowerCase() === DEMO_LOGIN.username && password === DEMO_LOGIN.password;
}
