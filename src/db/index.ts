import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not defined');
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
      max: process.env.VERCEL ? 1 : 10,
      // Supabase pooler presents a certificate chain Node rejects by default.
      ssl: { rejectUnauthorized: false },
    });
  }

  return drizzle(pool, { schema });
}

export { schema };
