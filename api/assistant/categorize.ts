import type { VercelRequest, VercelResponse } from '../types';
import { requireUser } from '../../lib/userGate';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!(await requireUser(req))) {
    res.status(401).json({ error: 'Wymagane logowanie' });
    return;
  }
  res.status(200).json({ useFallback: true });
}
