import { getDb, schema } from '../../src/db';

export function hasDatabase() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export { getDb, schema };
