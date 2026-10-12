import type { VercelRequest, VercelResponse } from '../types';
import { queryParam, sendError } from '../_lib/http';
import { dispatchDueReminders } from '../_lib/phonePush';

export const config = { runtime: 'nodejs', maxDuration: 30 };

function isCronAuthorized(req: VercelRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return true;
  const header = String(req.headers?.authorization || '');
  if (header === `Bearer ${secret}`) return true;
  return queryParam(req, 'secret') === secret;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!isCronAuthorized(req)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const result = await dispatchDueReminders();
    res.status(200).json({ ok: true, ...result, time: new Date().toISOString() });
  } catch (error) {
    console.error('Reminder cron failed:', error);
    res.status(500).json({ error: sendError(error) });
  }
}
