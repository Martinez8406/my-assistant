import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Brak DATABASE_URL');
  const out = process.argv.find((arg) => arg.startsWith('--out='))?.slice(6);
  if (!out) throw new Error('Użycie: npx tsx scripts/backup-legacy-data.ts --out=backups/legacy.json');
  const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const tables = ['memories', 'tasks', 'reminders', 'call_logs', 'chat_messages', 'assistant_settings'];
    const dump: Record<string, unknown[]> = {};
    for (const table of tables) {
      const { rows } = await client.query(`SELECT * FROM ${table}`);
      dump[table] = rows;
      const unassigned = rows.filter((row) => !row.user_id || row.user_id === '__legacy__').length;
      console.log(`${table}: ${rows.length} wierszy, w tym ${unassigned} bez konta`);
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(dump, null, 2), 'utf8');
    console.log(`Zapisano kopię: ${out}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
