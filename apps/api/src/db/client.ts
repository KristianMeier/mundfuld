import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema.js';

export type Db = ReturnType<typeof createDb>;

/** HTTP driver: one round trip per query, no open sockets – suits Vercel Functions. */
export function createDb(url = process.env['DATABASE_URL']) {
  if (!url) throw new Error('DATABASE_URL is not set');
  return drizzle({ client: neon(url), schema });
}

let cached: Db | undefined;
export function getDb(): Db {
  cached ??= createDb();
  return cached;
}
