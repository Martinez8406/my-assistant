import { and, eq } from 'drizzle-orm';
import { getDb, hasDatabase, schema } from './db';
import type { ReminderItem } from './models';
import { getReminderDueAt, isReminderDue } from './reminderDue';

const MAX_OVERDUE_MS = 12 * 60 * 60 * 1000;
const MAX_NTFY_DELAY_MS = 3 * 24 * 60 * 60 * 1000 - 60_000;
const TOPIC_SETTING = 'ntfy_topic';

function alertKey(id: string) {
  return `phone_alert:${id}`;
}

export function ntfyServer() {
  return (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/$/, '');
}

function topicFromUserId(userId: string) {
  const compact = userId.replace(/-/g, '').slice(0, 16);
  return `asystent-${compact}`;
}

export async function persistNtfyTopic(userId: string, topic: string) {
  const value = topic.trim();
  if (!value || !userId || !hasDatabase()) return;
  try {
    const db = getDb();
    await db
      .insert(schema.assistantSettings)
      .values({
        userId,
        key: TOPIC_SETTING,
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [schema.assistantSettings.userId, schema.assistantSettings.key],
        set: { value, updatedAt: new Date() },
      });
  } catch (error) {
    console.warn('Could not persist ntfy topic:', error);
  }
}

export async function resolveNtfyTopic(userId: string): Promise<string> {
  if (!userId) return '';
  if (hasDatabase()) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(schema.assistantSettings)
        .where(and(eq(schema.assistantSettings.userId, userId), eq(schema.assistantSettings.key, TOPIC_SETTING)));
      const saved = rows[0]?.value?.trim();
      if (saved) return saved;
    } catch (error) {
      console.warn('Could not read ntfy topic from database:', error);
    }
  }
  const generated = topicFromUserId(userId);
  await persistNtfyTopic(userId, generated);
  return generated;
}

export async function getPhoneAlertInfo(userId: string) {
  const topic = await resolveNtfyTopic(userId);
  const server = ntfyServer();
  return {
    topic,
    server,
    subscribeUrl: topic ? `${server}/${encodeURIComponent(topic)}` : '',
  };
}

export async function sendPhonePush(
  topic: string,
  title: string,
  body: string,
  opts: { atUnix?: number } = {}
): Promise<boolean> {
  if (!topic) {
    console.warn('Phone reminder skipped: missing ntfy topic');
    return false;
  }
  const server = ntfyServer();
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

async function getAlertStamp(userId: string, id: string): Promise<string | null> {
  if (!hasDatabase()) return null;
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.assistantSettings)
      .where(and(eq(schema.assistantSettings.userId, userId), eq(schema.assistantSettings.key, alertKey(id))));
    return rows[0]?.value || null;
  } catch {
    return null;
  }
}

async function setAlertStamp(userId: string, id: string, dueUnix: number) {
  if (!hasDatabase()) return;
  try {
    const db = getDb();
    const value = String(dueUnix);
    await db
      .insert(schema.assistantSettings)
      .values({
        userId,
        key: alertKey(id),
        value,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [schema.assistantSettings.userId, schema.assistantSettings.key],
        set: { value, updatedAt: new Date() },
      });
  } catch (error) {
    console.warn('Could not store phone alert stamp:', error);
  }
}

export async function scheduleReminderPush(userId: string, reminder: ReminderItem): Promise<boolean> {
  if (!userId || !reminder?.id || reminder.status !== 'active') return false;
  const due = getReminderDueAt(reminder);
  if (!due) return false;

  const dueUnix = Math.floor(due.getTime() / 1000);
  const now = Date.now();
  const existing = await getAlertStamp(userId, reminder.id);
  if (existing === String(dueUnix)) return true;
  if (due.getTime() < now - MAX_OVERDUE_MS) return false;

  const topic = await resolveNtfyTopic(userId);
  let ok = false;
  if (due.getTime() <= now) {
    ok = await sendPhonePush(topic, 'Przypomnienie', `${reminder.title} · ${reminder.time}`);
  } else if (due.getTime() - now <= MAX_NTFY_DELAY_MS) {
    ok = await sendPhonePush(topic, 'Przypomnienie', `${reminder.title} · ${reminder.time}`, { atUnix: dueUnix });
  } else {
    return false;
  }

  if (ok) await setAlertStamp(userId, reminder.id, dueUnix);
  return ok;
}

export async function notifyReminderOnPhone(userId: string, reminder: ReminderItem): Promise<boolean> {
  return scheduleReminderPush(userId, {
    ...reminder,
    status: reminder.status || 'active',
  });
}

type StoredReminder = ReminderItem & { userId: string };

export async function loadRemindersFromDb(): Promise<StoredReminder[]> {
  if (!hasDatabase()) return [];
  try {
    const db = getDb();
    const rows = await db.select().from(schema.reminders);
    return rows
      .filter((row) => row.userId)
      .map((row) => ({
        id: row.id,
        userId: String(row.userId),
        title: row.title,
        date: row.date,
        time: row.time,
        status: (row.status as ReminderItem['status']) || 'active',
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
      }));
  } catch (error) {
    console.warn('Could not load reminders for phone dispatcher:', error);
    return [];
  }
}

export async function markReminderTriggered(userId: string, id: string) {
  if (!hasDatabase()) return;
  try {
    const db = getDb();
    await db
      .update(schema.reminders)
      .set({ status: 'triggered' })
      .where(and(eq(schema.reminders.id, id), eq(schema.reminders.userId, userId)));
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
      const ok = await scheduleReminderPush(reminder.userId, reminder);
      if (ok) {
        await markReminderTriggered(reminder.userId, reminder.id);
        fired += 1;
      }
    } else if (due.getTime() - now.getTime() <= MAX_NTFY_DELAY_MS) {
      const ok = await scheduleReminderPush(reminder.userId, reminder);
      if (ok) scheduled += 1;
    }
  }

  return { fired, scheduled };
}
