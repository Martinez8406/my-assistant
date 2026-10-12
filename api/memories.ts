import type { VercelRequest, VercelResponse } from './types';
import { readBody, sendError } from './_lib/http';
import { insertMemory } from './_lib/persist';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const id = await insertMemory(readBody(req));
    res.status(200).json({ success: true, id });
  } catch (error) {
    const message = sendError(error);
    res.status(message.includes('wymagana') ? 400 : 500).json({ error: message });
  }
}
