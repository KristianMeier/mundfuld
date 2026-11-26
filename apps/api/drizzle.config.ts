import { defineConfig } from 'drizzle-kit';

// Migrations use the direct (unpooled) connection.
const url = process.env['DATABASE_URL_UNPOOLED'] ?? process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL_UNPOOLED is not set (see .env.example)');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
