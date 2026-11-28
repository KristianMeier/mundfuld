import * as z from 'zod/mini';

/** A demo user (F12) and all its data are deleted this long after it was created. */
export const DEMO_LIFETIME_HOURS = 24;
/** Days of seeded diary data, ending today (the visitor's local date). */
export const DEMO_SEED_DAYS = 14;
/** AI loggings per demo user (env DEMO_AI_LIMIT). The demo user lives 24 h, so this is per visit. */
export const DEFAULT_DEMO_AI_LIMIT = 10;

/**
 * POST /api/demo/start body: the visitor's local date, so "today" in the demo is their today.
 * `consent: true` = the visitor was shown da.auth.demoConsent (Anthropic/ElevenLabs, 14 days of
 * sample data, deleted after 24 h, 18+) and started the demo from it. The web and the app send it;
 * the server accepts it but does not require it yet, because app builds already on phones (and in
 * TestFlight) do not send it. Make it required once no such build is in use
 * (docs/decisions/r1-compliance.md).
 */
export const DemoStartInput = z.object({
  localDate: z.optional(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))),
  consent: z.optional(z.literal(true)),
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
 * The demo shortcut: typing "demo" / "demo" on the login screen starts a fresh demo user (the
 * same as "Prøv uden at oprette konto"), after the same consent step as the demo button. There
 * is no account with these credentials, so nobody shares data. It is NOT the App Review login –
 * App Review gets real accounts (docs/app-store.md); demo/demo is only a backup.
 */
export const DEMO_LOGIN = { username: 'demo', password: 'demo' } as const;

export function isDemoLogin(username: string, password: string): boolean {
  return username.trim().toLowerCase() === DEMO_LOGIN.username && password === DEMO_LOGIN.password;
}
