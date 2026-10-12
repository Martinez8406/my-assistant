import type { VercelRequest, VercelResponse } from './types';
import { sendError } from './_lib/http';
import { getPhoneAlertInfo } from './_lib/phonePush';

export const config = { runtime: 'nodejs' };

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    res.status(200).json(await getPhoneAlertInfo());
  } catch (error) {
    res.status(500).json({ error: sendError(error) });
  }
}
