import type { VercelRequest, VercelResponse } from '../types';
import { sendError } from '../_lib/http';
import { getPhoneAlertInfo, sendPhonePush } from '../_lib/phonePush';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const ok = await sendPhonePush('Przypomnienie', 'Test alarmu na zablokowanym telefonie');
    res.status(200).json({ success: ok, ...(await getPhoneAlertInfo()) });
  } catch (error) {
    res.status(500).json({ error: sendError(error) });
  }
}
