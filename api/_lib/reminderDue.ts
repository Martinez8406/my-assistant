import type { ReminderItem } from './models';

function padTime(timeStr: string): string {
  const match = String(timeStr || '')
    .trim()
    .match(/^(\d{1,2})(?::(\d{2}))?$/);
  if (!match) return '10:00';
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2] || '0')));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function applyTime(day: Date, time: string): Date {
  const [hour, minute] = padTime(time).split(':').map(Number);
  const next = new Date(day);
  next.setHours(hour, minute, 0, 0);
  return next;
}

export function getReminderDueAt(reminder: ReminderItem): Date | null {
  const time = padTime(reminder.time);
  const raw = String(reminder.date || 'dzisiaj').trim().toLowerCase();
  const parsed = Date.parse(reminder.createdAt);
  const ref = Number.isNaN(parsed) ? new Date() : new Date(parsed);

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return applyTime(new Date(`${raw}T00:00:00`), time);
  }
  if (raw === 'dzisiaj' || raw === 'dziś') return applyTime(new Date(ref), time);
  if (raw === 'jutro') {
    const next = new Date(ref);
    next.setDate(next.getDate() + 1);
    return applyTime(next, time);
  }
  if (raw === 'pojutrze') {
    const next = new Date(ref);
    next.setDate(next.getDate() + 2);
    return applyTime(next, time);
  }
  return applyTime(new Date(ref), time);
}

export function isReminderDue(reminder: ReminderItem, now: Date = new Date()): boolean {
  if (reminder.status !== 'active') return false;
  const due = getReminderDueAt(reminder);
  if (!due) return false;
  return due.getTime() <= now.getTime();
}
