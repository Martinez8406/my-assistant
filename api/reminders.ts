import type { VercelRequest, VercelResponse } from './types';
import { readBody, sendError } from './_lib/http';
import { upsertReminder } from './_lib/persist';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = readBody(req);
    const { id } = await upsertReminder({
      id: typeof body.id === 'string' ? body.id : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
      date: typeof body.date === 'string' ? body.date : undefined,
      time: typeof body.time === 'string' ? body.time : undefined,
      status: typeof body.status === 'string' ? body.status : undefined,
      createdAt: typeof body.createdAt === 'string' ? body.createdAt : undefined,
    });
    res.status(200).json({ success: true, id });
  } catch (error) {
    console.error('Error creating reminder:', error);
    res.status(500).json({ error: sendError(error) });
  }
}
