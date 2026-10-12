import type { VercelRequest, VercelResponse } from '../types';
import { queryParam, sendError } from '../_lib/http';
import { deleteMemory } from '../_lib/persist';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'DELETE') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    await deleteMemory(queryParam(req, 'id'));
    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: sendError(error) });
  }
}
