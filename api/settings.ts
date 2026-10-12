import type { VercelRequest, VercelResponse } from './types';
import { readBody, sendError } from './_lib/http';
import { upsertSetting } from './_lib/persist';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = readBody(req);
    const key = typeof body.key === 'string' ? body.key : '';
    if (!key) {
      res.status(400).json({ error: 'Brak klucza ustawienia' });
      return;
    }
    await upsertSetting(key, body.value);
    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: sendError(error) });
  }
}
