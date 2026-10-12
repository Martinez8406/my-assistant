import type { VercelRequest, VercelResponse } from './types';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const raw = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  let url = raw;
  try {
    const parsed = new URL(raw);
    parsed.pathname = '';
    parsed.search = '';
    parsed.hash = '';
    url = parsed.toString().replace(/\/$/, '');
  } catch {
    url = raw.replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/i, '');
  }

  res.status(200).json({
    url,
    anonKey: (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim(),
  });
}
