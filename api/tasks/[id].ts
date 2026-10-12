import type { VercelRequest, VercelResponse } from '../types';
import { queryParam, readBody, sendError } from '../_lib/http';
import { deleteTask, patchTask } from '../_lib/persist';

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
      await patchTask(id, typeof body.status === 'string' ? body.status : 'pending');
      res.status(200).json({ success: true });
      return;
    }
    if (req.method === 'DELETE') {
      await deleteTask(id);
      res.status(200).json({ success: true });
      return;
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    res.status(500).json({ error: sendError(error) });
  }
}
