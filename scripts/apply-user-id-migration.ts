import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Brak DATABASE_URL');
  const sqlPath = path.join(process.cwd(), 'src/db/migrations/0001_add_user_id.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Migracja user_id zakończona. Istniejące notatki/zadania/przypomnienia nadal mają user_id NULL.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
