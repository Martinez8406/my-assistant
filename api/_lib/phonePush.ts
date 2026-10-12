import { eq } from 'drizzle-orm';
import { ReminderItem } from '../../src/types';
import { getReminderDueAt, isReminderDue } from '../../src/utils/reminderSchedule';
import { getDb, hasDatabase, schema } from './db';

const MAX_OVERDUE_MS = 12 * 60 * 60 * 1000;
const MAX_NTFY_DELAY_MS = 3 * 24 * 60 * 60 * 1000 - 60_000;
const TOPIC_SETTING = 'ntfy_topic';

function alertKey(id: string) {
  return `phone_alert:${id}`;
}

export function ntfyServer() {
  return (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/$/, '');
}

export async function persistNtfyTopic(topic: string) {
  const value = topic.trim();
  if (!value || !hasDatabase()) return;
  try {
    const db = getDb();
    await db
      .insert(schema.assistantSettings)
      .values({
        key: TOPIC_SETTING,
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.assistantSettings.key,
        set: { value, updatedAt: new Date() },
      });
  } catch (error) {
    console.warn('Could not persist ntfy topic:', error);
  }
}

export async function resolveNtfyTopic(): Promise<string> {
  const fromEnv = process.env.NTFY_TOPIC?.trim();
  if (fromEnv) {
    await persistNtfyTopic(fromEnv);
    return fromEnv;
  }
  if (!hasDatabase()) return '';
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.assistantSettings)
      .where(eq(schema.assistantSettings.key, TOPIC_SETTING));
    return rows[0]?.value?.trim() || '';
  } catch (error) {
    console.warn('Could not read ntfy topic from database:', error);
    return '';
  }
}

export async function getPhoneAlertInfo() {
  const topic = await resolveNtfyTopic();
  const server = ntfyServer();
  return {
    topic,
    server,
    subscribeUrl: topic ? `${server}/${encodeURIComponent(topic)}` : '',
  };
}

export async function sendPhonePush(
  title: string,
  body: string,
  opts: { atUnix?: number } = {}
): Promise<boolean> {
  const { topic, server } = await getPhoneAlertInfo();
  if (!topic) {
    console.warn('Phone reminder skipped: missing NTFY_TOPIC');
    return false;
  }

  const headers: Record<string, string> = {
    Title: title,
    Priority: 'urgent',
    Tags: 'alarm_clock',
    'Content-Type': 'text/plain; charset=utf-8',
  };
  if (opts.atUnix && opts.atUnix * 1000 > Date.now() + 5000) {
    headers.At = String(opts.atUnix);
  }

  try {
    const res = await fetch(`${server}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers,
      body,
    });
    if (res.ok) {
      console.log(`Phone reminder sent via ntfy (${res.status}): ${body}`);
      return true;
    }
    console.warn('Phone reminder failed with status:', res.status);
    return false;
  } catch (error) {
    console.warn('Phone reminder failed:', error);
    return false;
  }
}

async function getAlertStamp(id: string): Promise<string | null> {
  if (!hasDatabase()) return null;
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.assistantSettings)
      .where(eq(schema.assistantSettings.key, alertKey(id)));
    return rows[0]?.value || null;
  } catch {
    return null;
  }
}

async function setAlertStamp(id: string, dueUnix: number) {
  if (!hasDatabase()) return;
  try {
    const db = getDb();
    const value = String(dueUnix);
    await db
      .insert(schema.assistantSettings)
      .values({
        key: alertKey(id),
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.assistantSettings.key,
        set: { value, updatedAt: new Date() },
      });
  } catch (error) {
    console.warn('Could not store phone alert stamp:', error);
  }
}

export async function scheduleReminderPush(reminder: ReminderItem): Promise<boolean> {
  if (!reminder?.id || reminder.status !== 'active') return false;
  const due = getReminderDueAt(reminder);
  if (!due) return false;

  const dueUnix = Math.floor(due.getTime() / 1000);
  const now = Date.now();
  const existing = await getAlertStamp(reminder.id);
  if (existing === String(dueUnix)) return true;
  if (due.getTime() < now - MAX_OVERDUE_MS) return false;

  let ok = false;
  if (due.getTime() <= now) {
    ok = await sendPhonePush('Przypomnienie', `${reminder.title} · ${reminder.time}`);
  } else if (due.getTime() - now <= MAX_NTFY_DELAY_MS) {
    ok = await sendPhonePush('Przypomnienie', `${reminder.title} · ${reminder.time}`, { atUnix: dueUnix });
  } else {
    return false;
  }

  if (ok) await setAlertStamp(reminder.id, dueUnix);
  return ok;
}

export async function notifyReminderOnPhone(reminder: ReminderItem): Promise<boolean> {
  return scheduleReminderPush({
    ...reminder,
    status: reminder.status || 'active',
  });
}

export async function loadRemindersFromDb(): Promise<ReminderItem[]> {
  if (!hasDatabase()) return [];
  const db = getDb();
  const rows = await db.select().from(schema.reminders);
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    date: row.date,
    time: row.time,
    status: (row.status as ReminderItem['status']) || 'active',
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  }));
}

export async function markReminderTriggered(id: string) {
  if (!hasDatabase()) return;
  try {
    const db = getDb();
    await db.update(schema.reminders).set({ status: 'triggered' }).where(eq(schema.reminders.id, id));
  } catch (error) {
    console.warn('Could not mark reminder as triggered:', error);
  }
}

export async function dispatchDueReminders(): Promise<{ fired: number; scheduled: number }> {
  const reminders = await loadRemindersFromDb();
  const now = new Date();
  let fired = 0;
  let scheduled = 0;

  for (const reminder of reminders) {
    if (reminder.status !== 'active') continue;
    const due = getReminderDueAt(reminder);
    if (!due) continue;

    if (isReminderDue(reminder, now)) {
      if (now.getTime() - due.getTime() > MAX_OVERDUE_MS) continue;
      const ok = await scheduleReminderPush(reminder);
      if (ok) {
        await markReminderTriggered(reminder.id);
        fired += 1;
      }
    } else if (due.getTime() - now.getTime() <= MAX_NTFY_DELAY_MS) {
      const ok = await scheduleReminderPush(reminder);
      if (ok) scheduled += 1;
    }
  }

  return { fired, scheduled };
}
