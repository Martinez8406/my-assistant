import type { VercelRequest, VercelResponse } from '../types';
import { queryParam, readBody, sendError } from '../_lib/http';
import { deleteReminder, patchReminder } from '../_lib/persist';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = queryParam(req, 'id');
  if (!id) {
    res.status(400).json({ error: 'Brak identyfikatora' });
    return;
  }

  try {
    if (req.method === 'PATCH') {
      const body = readBody(req);
      await patchReminder(id, {
        status: typeof body.status === 'string' ? body.status : undefined,
        date: typeof body.date === 'string' ? body.date : undefined,
        time: typeof body.time === 'string' ? body.time : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
      });
      res.status(200).json({ success: true });
      return;
    }

    if (req.method === 'DELETE') {
      await deleteReminder(id);
      res.status(200).json({ success: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Error updating reminder:', error);
    res.status(500).json({ error: sendError(error) });
  }
}
