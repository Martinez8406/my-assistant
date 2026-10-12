import type { VercelRequest, VercelResponse } from '../types';
import { readBody, sendError } from '../_lib/http';
import type { ReminderItem } from '../_lib/models';
import { notifyReminderOnPhone } from '../_lib/phonePush';

export const config = { runtime: 'nodejs' };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const reminder = readBody(req);
    if (!reminder.id || !reminder.title) {
      res.status(400).json({ error: 'Brak przypomnienia' });
      return;
    }
    const ok = await notifyReminderOnPhone({
      id: String(reminder.id),
      title: String(reminder.title),
      date: String(reminder.date || ''),
      time: String(reminder.time || ''),
      status: (typeof reminder.status === 'string' ? reminder.status : 'active') as ReminderItem['status'],
      createdAt: String(reminder.createdAt || new Date().toISOString()),
    });
    res.status(200).json({ success: ok });
  } catch (error) {
    res.status(500).json({ error: sendError(error) });
  }
}
