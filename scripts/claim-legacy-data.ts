import fs from 'fs';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

function arg(name: string) {
  return process.argv.find((item) => item.startsWith(`--${name}=`))?.slice(name.length + 3);
}

async function main() {
  const ownerId = arg('owner-id');
  const ownerEmail = arg('owner-email') || '';
  const backupFile = arg('backup-file');
  const confirm = arg('confirm');
  if (!ownerId || !backupFile || confirm !== 'ASSIGN-LEGACY-TO-OWNER') {
    throw new Error(
      'Użycie: npx tsx scripts/claim-legacy-data.ts --owner-id=UUID --backup-file=backups/legacy.json --confirm=ASSIGN-LEGACY-TO-OWNER [--owner-email=ty@email]'
    );
  }
  if (!/^[0-9a-f-]{36}$/i.test(ownerId)) {
    throw new Error('owner-id musi być UUID konta z Supabase Auth');
  }
  if (!fs.existsSync(backupFile)) {
    throw new Error(`Brak kopii zapasowej: ${backupFile}. Najpierw uruchom backup-legacy-data.ts`);
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Brak DATABASE_URL');

  const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query('BEGIN');
    const tables = ['memories', 'tasks', 'reminders', 'call_logs', 'chat_messages'];
    for (const table of tables) {
      const result = await client.query(`UPDATE ${table} SET user_id = $1 WHERE user_id IS NULL`, [ownerId]);
      console.log(`${table}: przypisano ${result.rowCount} wierszy`);
    }
    const settings = await client.query(
      `UPDATE assistant_settings SET user_id = $1 WHERE user_id = '__legacy__'`,
      [ownerId]
    );
    console.log(`assistant_settings: przypisano ${settings.rowCount} wierszy`);

    const existingTopic = process.env.NTFY_TOPIC?.trim();
    if (existingTopic) {
      await client.query(
        `INSERT INTO assistant_settings (user_id, key, value, updated_at)
         VALUES ($1, 'ntfy_topic', $2, NOW())
         ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [ownerId, existingTopic]
      );
      console.log(`Zachowano dotychczasowy temat ntfy dla właściciela.`);
    }

    await client.query('COMMIT');
    console.log(
      `Gotowe. Dane legacy należą do ${ownerEmail || ownerId}. Kopia: ${backupFile}. Inne konta nie otrzymały tych rekordów.`
    );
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
