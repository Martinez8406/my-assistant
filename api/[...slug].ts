import type { VercelRequest, VercelResponse } from './types';
import { queryParam, readBody, sendError } from './_lib/http';
import type { ReminderItem } from './_lib/models';
import {
  deleteMemory,
  deleteReminder,
  deleteTask,
  insertCallLog,
  insertMemory,
  insertMessage,
  insertTask,
  loadAppState,
  patchReminder,
  patchTask,
  upsertReminder,
  upsertSetting,
} from './_lib/persist';
import {
  dispatchDueReminders,
  getPhoneAlertInfo,
  notifyReminderOnPhone,
  sendPhonePush,
} from './_lib/phonePush';

function slugParts(req: VercelRequest): string[] {
  const raw = req.query?.slug;
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) return raw.split('/').filter(Boolean);
  const path = String(req.url || '').split('?')[0];
  return path.replace(/^\/api\/?/, '').split('/').filter(Boolean);
}

function methodNotAllowed(res: VercelResponse) {
  res.status(405).json({ error: 'Method not allowed' });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const parts = slugParts(req);
  const method = req.method || 'GET';
  const resource = parts[0] || '';
  const id = parts[1] || queryParam(req, 'id');

  try {
    if (resource === 'state') {
      if (method !== 'GET') return methodNotAllowed(res);
      res.status(200).json(await loadAppState());
      return;
    }

    if (resource === 'presence') {
      res.status(200).json({ success: true });
      return;
    }

    if (resource === 'reminders') {
      if (method === 'POST') {
        const body = readBody(req);
        const saved = await upsertReminder({
          id: typeof body.id === 'string' ? body.id : undefined,
          title: typeof body.title === 'string' ? body.title : undefined,
          date: typeof body.date === 'string' ? body.date : undefined,
          time: typeof body.time === 'string' ? body.time : undefined,
          status: typeof body.status === 'string' ? body.status : undefined,
          createdAt: typeof body.createdAt === 'string' ? body.createdAt : undefined,
        });
        res.status(200).json({ success: true, id: saved.id });
        return;
      }
      if (method === 'PATCH') {
        if (!id) {
          res.status(400).json({ error: 'Brak identyfikatora' });
          return;
        }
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
      if (method === 'DELETE') {
        if (!id) {
          res.status(400).json({ error: 'Brak identyfikatora' });
          return;
        }
        await deleteReminder(id);
        res.status(200).json({ success: true });
        return;
      }
      return methodNotAllowed(res);
    }

    if (resource === 'phone-alerts') {
      if (!id && method === 'GET') {
        res.status(200).json(await getPhoneAlertInfo());
        return;
      }
      if (id === 'test' && method === 'POST') {
        const ok = await sendPhonePush('Przypomnienie', 'Test alarmu na zablokowanym telefonie');
        res.status(200).json({ success: ok, ...(await getPhoneAlertInfo()) });
        return;
      }
      if (id === 'notify' && method === 'POST') {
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
        return;
      }
      return methodNotAllowed(res);
    }

    if (resource === 'cron' && id === 'reminders') {
      if (method !== 'GET' && method !== 'POST') return methodNotAllowed(res);
      const secret = process.env.CRON_SECRET?.trim();
      if (secret) {
        const header = String(req.headers?.authorization || '');
        if (header !== `Bearer ${secret}` && queryParam(req, 'secret') !== secret) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
      }
      const result = await dispatchDueReminders();
      res.status(200).json({ ok: true, ...result, time: new Date().toISOString() });
      return;
    }

    if (resource === 'memories') {
      if (method === 'POST') {
        const memId = await insertMemory(readBody(req));
        res.status(200).json({ success: true, id: memId });
        return;
      }
      if (method === 'DELETE') {
        await deleteMemory(id);
        res.status(200).json({ success: true });
        return;
      }
      return methodNotAllowed(res);
    }

    if (resource === 'tasks') {
      if (method === 'POST') {
        const taskId = await insertTask(readBody(req));
        res.status(200).json({ success: true, id: taskId });
        return;
      }
      if (method === 'PATCH') {
        if (!id) {
          res.status(400).json({ error: 'Brak identyfikatora' });
          return;
        }
        const body = readBody(req);
        await patchTask(id, typeof body.status === 'string' ? body.status : 'pending');
        res.status(200).json({ success: true });
        return;
      }
      if (method === 'DELETE') {
        await deleteTask(id);
        res.status(200).json({ success: true });
        return;
      }
      return methodNotAllowed(res);
    }

    if (resource === 'messages' && method === 'POST') {
      const msgId = await insertMessage(readBody(req));
      res.status(200).json({ success: true, id: msgId });
      return;
    }

    if (resource === 'call-logs' && method === 'POST') {
      const callId = await insertCallLog(readBody(req));
      res.status(200).json({ success: true, id: callId });
      return;
    }

    if (resource === 'settings' && method === 'POST') {
      const body = readBody(req);
      const key = typeof body.key === 'string' ? body.key : '';
      if (!key) {
        res.status(400).json({ error: 'Brak klucza ustawienia' });
        return;
      }
      await upsertSetting(key, body.value);
      res.status(200).json({ success: true });
      return;
    }

    res.status(404).json({ error: 'Not found' });
  } catch (error) {
    const message = sendError(error);
    const code = message.includes('wymagan') ? 400 : 500;
    console.error('Store API failed:', message);
    res.status(code).json({ error: message });
  }
}
