import { ReminderItem, TaskItem } from '../types';
import { parseReminderDueAt, padTime } from './reminderSchedule';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function calendarStamp(date: Date): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}T${pad2(date.getHours())}${pad2(date.getMinutes())}00`;
}

export function googleCalendarEventUrl(input: {
  title: string;
  start: Date;
  durationMinutes?: number;
  details?: string;
}): string {
  const start = input.start;
  const end = new Date(start.getTime() + (input.durationMinutes ?? 30) * 60 * 1000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: input.title,
    dates: `${calendarStamp(start)}/${calendarStamp(end)}`,
    details: input.details || '',
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Warsaw',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function parseTaskDueAt(task: Pick<TaskItem, 'dueDate' | 'dueTime'>): Date | null {
  const raw = String(task.dueDate || '').trim();
  const timeFromLabel = raw.match(/\bo\s+(\d{1,2}:\d{2})\b/i);
  const datePart = raw.replace(/\s+o\s+\d{1,2}:\d{2}\b/i, '').trim();
  const time = task.dueTime || timeFromLabel?.[1] || '';
  if (!datePart && !time) return null;
  return parseReminderDueAt(datePart || 'dzisiaj', time || '10:00');
}

export function reminderCalendarUrl(reminder: Pick<ReminderItem, 'title' | 'date' | 'time'>): string | null {
  const start = parseReminderDueAt(reminder.date, reminder.time);
  if (!start) return null;
  return googleCalendarEventUrl({
    title: reminder.title,
    start,
    durationMinutes: 30,
    details: `Przypomnienie z My Assistant · ${reminder.date} o ${padTime(reminder.time)}`,
  });
}

export function taskCalendarUrl(task: Pick<TaskItem, 'title' | 'description' | 'dueDate' | 'dueTime'>): string | null {
  const start = parseTaskDueAt(task) || (() => {
    const fallback = new Date();
    fallback.setMinutes(0, 0, 0);
    fallback.setHours(fallback.getHours() + 1);
    return fallback;
  })();
  return googleCalendarEventUrl({
    title: task.title,
    start,
    durationMinutes: 60,
    details: task.description || `Zadanie z My Assistant${task.dueDate ? ` · termin: ${task.dueDate}` : ''}`,
  });
}

export function openGoogleCalendarUrl(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}
