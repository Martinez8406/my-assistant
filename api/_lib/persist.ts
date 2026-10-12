import { desc, eq } from 'drizzle-orm';
import { ReminderItem } from '../../src/types';
import { getDb, hasDatabase, schema } from './db';
import { scheduleReminderPush } from './phonePush';

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export async function upsertReminder(input: {
  id?: string;
  title?: string;
  date?: string;
  time?: string;
  status?: string;
  createdAt?: string;
}): Promise<{ id: string; reminder: ReminderItem }> {
  const id = asString(input.id) || `rem_${Date.now()}`;
  const reminder: ReminderItem = {
    id,
    title: asString(input.title),
    date: asString(input.date),
    time: asString(input.time),
    status: (asString(input.status, 'active') as ReminderItem['status']) || 'active',
    createdAt: asString(input.createdAt, new Date().toISOString()),
  };

  if (hasDatabase()) {
    const db = getDb();
    await db
      .insert(schema.reminders)
      .values({
        id,
        title: reminder.title,
        date: reminder.date,
        time: reminder.time,
        status: reminder.status,
        createdAt: new Date(reminder.createdAt),
      })
      .onConflictDoUpdate({
        target: schema.reminders.id,
        set: {
          title: reminder.title,
          date: reminder.date,
          time: reminder.time,
          status: reminder.status,
        },
      });
  }

  if (reminder.status === 'active') {
    void scheduleReminderPush(reminder);
  }

  return { id, reminder };
}

export async function patchReminder(
  id: string,
  patch: { status?: string; date?: string; time?: string; title?: string }
): Promise<ReminderItem | null> {
  if (!id) return null;
  const next: Record<string, string> = {};
  if (typeof patch.status === 'string') next.status = patch.status;
  if (typeof patch.date === 'string') next.date = patch.date;
  if (typeof patch.time === 'string') next.time = patch.time;
  if (typeof patch.title === 'string') next.title = patch.title;

  let current: ReminderItem | null = null;
  if (hasDatabase()) {
    const db = getDb();
    if (Object.keys(next).length > 0) {
      await db.update(schema.reminders).set(next).where(eq(schema.reminders.id, id));
    }
    const rows = await db.select().from(schema.reminders).where(eq(schema.reminders.id, id));
    const row = rows[0];
    if (row) {
      current = {
        id: row.id,
        title: row.title,
        date: row.date,
        time: row.time,
        status: (row.status as ReminderItem['status']) || 'active',
        createdAt: asIso(row.createdAt),
      };
    }
  }

  if (current?.status === 'active') {
    void scheduleReminderPush(current);
  }

  return current;
}

export async function deleteReminder(id: string) {
  if (!id || !hasDatabase()) return;
  const db = getDb();
  await db.delete(schema.reminders).where(eq(schema.reminders.id, id));
}

export async function loadAppState() {
  if (!hasDatabase()) {
    return { hasDatabase: false };
  }

  const db = getDb();
  const [allMemories, allTasks, allReminders, allCallLogs, allMessages, settings] = await Promise.all([
    db.select().from(schema.memories).orderBy(desc(schema.memories.createdAt)),
    db.select().from(schema.tasks).orderBy(desc(schema.tasks.createdAt)),
    db.select().from(schema.reminders).orderBy(desc(schema.reminders.createdAt)),
    db.select().from(schema.callLogs).orderBy(desc(schema.callLogs.timestamp)),
    db.select().from(schema.chatMessages).orderBy(schema.chatMessages.timestamp),
    db.select().from(schema.assistantSettings),
  ]);

  let busyState = { isBusy: false, untilTimestamp: null as number | null };
  let voiceEnabled = true;
  let voiceId: string | undefined;

  for (const setting of settings) {
    if (setting.key === 'busy_state') {
      try {
        busyState = JSON.parse(setting.value);
      } catch {}
    } else if (setting.key === 'voice_enabled') {
      try {
        voiceEnabled = JSON.parse(setting.value);
      } catch {}
    } else if (setting.key === 'voice_id') {
      const raw = (() => {
        try {
          const parsed = JSON.parse(setting.value);
          return typeof parsed === 'string' ? parsed : setting.value;
        } catch {
          return setting.value;
        }
      })();
      if (/^[a-zA-Z0-9_-]{8,64}$/.test(raw)) voiceId = raw;
    }
  }

  return {
    hasDatabase: true,
    memories: allMemories.map((m) => ({
      id: m.id,
      content: m.content,
      category: m.category || 'general',
      source: m.source || 'voice',
      createdAt: asIso(m.createdAt),
    })),
    tasks: allTasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description || undefined,
      status: t.status as 'pending' | 'completed',
      dueDate: t.dueDate || undefined,
      createdAt: asIso(t.createdAt),
      completedAt: t.completedAt ? asIso(t.completedAt) : undefined,
    })),
    reminders: allReminders.map((r) => ({
      id: r.id,
      title: r.title,
      date: r.date,
      time: r.time,
      status: r.status as ReminderItem['status'],
      createdAt: asIso(r.createdAt),
    })),
    callLogs: allCallLogs.map((c) => ({
      id: c.id,
      caller: c.caller,
      phone: c.phone || '',
      subject: c.subject,
      summary: c.summary,
      actionTask: c.actionTask || undefined,
      transcript: c.transcript ? JSON.parse(c.transcript) : [],
      timestamp: asIso(c.timestamp),
    })),
    messages: allMessages.map((m) => ({
      id: m.id,
      sender: m.sender,
      text: m.text,
      timestamp: asIso(m.timestamp),
      actionMeta: m.actionMeta ? JSON.parse(m.actionMeta) : undefined,
    })),
    busyState,
    voiceEnabled,
    voiceId,
  };
}

export async function insertMemory(body: Record<string, unknown>) {
  const content = asString(body.content);
  if (!content) throw new Error('Treść pamięci jest wymagana');
  const id = asString(body.id) || `mem_${Date.now()}`;
  if (hasDatabase()) {
    const db = getDb();
    await db.insert(schema.memories).values({
      id,
      content,
      category: asString(body.category, 'general'),
      source: asString(body.source, 'voice'),
      createdAt: new Date(),
    });
  }
  return id;
}

export async function deleteMemory(id: string) {
  if (!id || !hasDatabase()) return;
  const db = getDb();
  await db.delete(schema.memories).where(eq(schema.memories.id, id));
}

export async function insertTask(body: Record<string, unknown>) {
  const title = asString(body.title);
  if (!title) throw new Error('Tytuł zadania jest wymagany');
  const id = asString(body.id) || `task_${Date.now()}`;
  if (hasDatabase()) {
    const db = getDb();
    await db.insert(schema.tasks).values({
      id,
      title,
      description: typeof body.description === 'string' ? body.description : undefined,
      dueDate: typeof body.dueDate === 'string' ? body.dueDate : undefined,
      status: asString(body.status, 'pending'),
      createdAt: new Date(),
    });
  }
  return id;
}

export async function patchTask(id: string, status: string) {
  if (!id || !hasDatabase()) return;
  const db = getDb();
  await db
    .update(schema.tasks)
    .set({
      status,
      completedAt: status === 'completed' ? new Date() : null,
    })
    .where(eq(schema.tasks.id, id));
}

export async function deleteTask(id: string) {
  if (!id || !hasDatabase()) return;
  const db = getDb();
  await db.delete(schema.tasks).where(eq(schema.tasks.id, id));
}

export async function insertMessage(body: Record<string, unknown>) {
  const id = asString(body.id) || `msg_${Date.now()}`;
  if (hasDatabase()) {
    const db = getDb();
    await db.insert(schema.chatMessages).values({
      id,
      sender: asString(body.sender),
      text: asString(body.text),
      actionMeta: body.actionMeta ? JSON.stringify(body.actionMeta) : null,
      timestamp: new Date(),
    });
  }
  return id;
}

export async function insertCallLog(body: Record<string, unknown>) {
  const id = asString(body.id) || `call_${Date.now()}`;
  if (hasDatabase()) {
    const db = getDb();
    await db.insert(schema.callLogs).values({
      id,
      caller: asString(body.caller),
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      subject: asString(body.subject),
      summary: asString(body.summary),
      actionTask: typeof body.actionTask === 'string' ? body.actionTask : undefined,
      transcript: body.transcript ? JSON.stringify(body.transcript) : null,
      timestamp: new Date(),
    });
  }
  return id;
}

export async function upsertSetting(key: string, value: unknown) {
  if (!key || !hasDatabase()) return;
  const db = getDb();
  const stringValue = typeof value === 'string' ? value : JSON.stringify(value);
  await db
    .insert(schema.assistantSettings)
    .values({
      key,
      value: stringValue,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.assistantSettings.key,
      set: {
        value: stringValue,
        updatedAt: new Date(),
      },
    });
}
