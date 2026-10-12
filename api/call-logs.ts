import type { VercelRequest, VercelResponse } from './types';
import { readBody, sendError } from './_lib/http';
import { insertCallLog } from './_lib/persist';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const id = await insertCallLog(readBody(req));
    res.status(200).json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: sendError(error) });
  }
}
