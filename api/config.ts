import type { VercelRequest, VercelResponse } from './types';
import { publicSupabaseConfig } from './_lib/auth';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  if (_req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const { url, anonKey } = publicSupabaseConfig();
  res.status(200).json({ url, anonKey });
}
