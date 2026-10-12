import type { VercelRequest, VercelResponse } from './types';
import { queryParam, readBody, sendError } from './_lib/http';
import type { ReminderItem } from './_lib/models';

function publicSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth)\/v1$/i, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  return { url, anonKey };
}

function isCronAuthorized(req: VercelRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = String(req.headers?.authorization || req.headers?.Authorization || '');
  if (header === `Bearer ${secret}`) return true;
  const query = req.query?.secret;
  const querySecret = Array.isArray(query) ? query[0] : query;
  return String(querySecret || '') === secret;
}

async function requireUser(req: VercelRequest) {
  const raw = req.headers?.authorization || req.headers?.Authorization || '';
  const header = Array.isArray(raw) ? raw[0] : String(raw || '');
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const { url, anonKey } = publicSupabaseConfig();
  if (!url || !anonKey || !token) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data.id ? data : null;
  } catch {
    return null;
  }
}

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
    if ((resource === 'config' || (resource === 'auth' && id === 'config')) && method === 'GET') {
      const { url, anonKey } = publicSupabaseConfig();
      res.status(200).json({ url, anonKey });
      return;
    }

    if (resource === 'cron' && id === 'reminders') {
      if (method !== 'GET' && method !== 'POST') return methodNotAllowed(res);
      if (!isCronAuthorized(req)) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const { dispatchDueReminders } = await import('./_lib/phonePush');
      const result = await dispatchDueReminders();
      res.status(200).json({ ok: true, ...result, time: new Date().toISOString() });
      return;
    }

    const user = await requireUser(req);
    if (!user) {
      res.status(401).json({ error: 'Wymagane logowanie' });
      return;
    }
    const userId = user.id;
    const {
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
    } = await import('./_lib/persist');
    const { getPhoneAlertInfo, notifyReminderOnPhone, sendPhonePush } = await import('./_lib/phonePush');

    if (resource === 'state') {
      if (method !== 'GET') return methodNotAllowed(res);
      res.status(200).json(await loadAppState(userId));
      return;
    }

    if (resource === 'presence') {
      res.status(200).json({ success: true });
      return;
    }

    if (resource === 'reminders') {
      if (method === 'POST') {
        const body = readBody(req);
        const saved = await upsertReminder(userId, {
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
        await patchReminder(userId, id, {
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
        await deleteReminder(userId, id);
        res.status(200).json({ success: true });
        return;
      }
      return methodNotAllowed(res);
    }

    if (resource === 'phone-alerts') {
      if (!id && method === 'GET') {
        res.status(200).json(await getPhoneAlertInfo(userId));
        return;
      }
      if (id === 'test' && method === 'POST') {
        const info = await getPhoneAlertInfo(userId);
        const ok = await sendPhonePush(info.topic, 'Przypomnienie', 'Test alarmu na zablokowanym telefonie');
        res.status(200).json({ success: ok, ...info });
        return;
      }
      if (id === 'notify' && method === 'POST') {
        const reminder = readBody(req);
        if (!reminder.id || !reminder.title) {
          res.status(400).json({ error: 'Brak przypomnienia' });
          return;
        }
        const ok = await notifyReminderOnPhone(userId, {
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

    if (resource === 'memories') {
      if (method === 'POST') {
        const memId = await insertMemory(userId, readBody(req));
        res.status(200).json({ success: true, id: memId });
        return;
      }
      if (method === 'DELETE') {
        await deleteMemory(userId, id);
        res.status(200).json({ success: true });
        return;
      }
      return methodNotAllowed(res);
    }

    if (resource === 'tasks') {
      if (method === 'POST') {
        const taskId = await insertTask(userId, readBody(req));
        res.status(200).json({ success: true, id: taskId });
        return;
      }
      if (method === 'PATCH') {
        if (!id) {
          res.status(400).json({ error: 'Brak identyfikatora' });
          return;
        }
        const body = readBody(req);
        await patchTask(userId, id, typeof body.status === 'string' ? body.status : 'pending');
        res.status(200).json({ success: true });
        return;
      }
      if (method === 'DELETE') {
        await deleteTask(userId, id);
        res.status(200).json({ success: true });
        return;
      }
      return methodNotAllowed(res);
    }

    if (resource === 'messages' && method === 'POST') {
      const msgId = await insertMessage(userId, readBody(req));
      res.status(200).json({ success: true, id: msgId });
      return;
    }

    if (resource === 'call-logs' && method === 'POST') {
      const callId = await insertCallLog(userId, readBody(req));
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
      await upsertSetting(userId, key, body.value);
      res.status(200).json({ success: true });
      return;
    }

    res.status(404).json({ error: 'Not found' });
  } catch (error) {
    const status =
      error && typeof error === 'object' && 'status' in error ? Number((error as { status: number }).status) : 0;
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: error instanceof Error ? error.message : 'Błąd' });
      return;
    }
    const message = sendError(error);
    console.error('Store API failed:', message);
    res.status(500).json({ error: message });
  }
}
