import type { VercelRequest, VercelResponse } from './types';
import { sendError } from './_lib/http';
import { loadAppState } from './_lib/persist';

export const config = { runtime: 'nodejs' };

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    res.status(200).json(await loadAppState());
  } catch (error) {
    console.error('Error fetching state from PostgreSQL:', error);
    res.status(500).json({ error: sendError(error) });
  }
}
