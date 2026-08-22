import { ReminderItem } from '../types';

const POLISH_MONTHS: Record<string, number> = {
  stycznia: 0,
  styczeń: 0,
  lutego: 1,
  luty: 1,
  marca: 2,
  marzec: 2,
  kwietnia: 3,
  kwiecień: 3,
  maja: 4,
  maj: 4,
  czerwca: 5,
  czerwiec: 5,
  lipca: 6,
  lipiec: 6,
  sierpnia: 7,
  sierpień: 7,
  września: 8,
  wrzesień: 8,
  października: 9,
  październik: 9,
  listopada: 10,
  listopad: 10,
  grudnia: 11,
  grudzień: 11,
};

const POLISH_WEEKDAYS: Record<string, number> = {
  niedziela: 0,
  niedzielę: 0,
  poniedziałek: 1,
  wtorek: 2,
  środa: 3,
  środę: 3,
  czwartek: 4,
  piątek: 5,
  sobota: 6,
  sobotę: 6,
};

export function parseRelativeOffsetMs(text: string): number | null {
  const raw = String(text || '');
  if (/za\s+pół\s+godziny/i.test(raw)) return 30 * 60 * 1000;
  if (/za\s+(?:jedną\s+)?godzinę/i.test(raw)) return 60 * 60 * 1000;
  const minutes = raw.match(/za\s+(\d+)\s*(?:minut[yę]?|min\.?)/i);
  if (minutes) return Number(minutes[1]) * 60 * 1000;
  const hours = raw.match(/za\s+(\d+)\s*(?:godzin[yę]?|h\b)/i);
  if (hours) return Number(hours[1]) * 60 * 60 * 1000;
  return null;
}

export function padTime(time: string): string {
  const match = String(time || '')
    .trim()
    .match(/^(\d{1,2})(?::(\d{1,2}))?/);
  if (!match) return '10:00';
  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const minutes = Math.min(59, Math.max(0, Number(match[2] || '0')));
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatDateYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function applyTime(date: Date, time: string): Date {
  const [hours, minutes] = padTime(time).split(':').map(Number);
  const next = new Date(date);
  next.setHours(hours, minutes, 0, 0);
  return next;
}

function nextWeekday(from: Date, weekday: number): Date {
  const next = new Date(from);
  const delta = (weekday - next.getDay() + 7) % 7;
  next.setDate(next.getDate() + delta);
  return next;
}

export function parseReminderDueAt(
  dateStr: string,
  timeStr: string,
  reference: Date = new Date()
): Date | null {
  const time = padTime(timeStr);
  const raw = String(dateStr || 'dzisiaj').trim().toLowerCase();
  const ref = new Date(reference);

  const relativeMs = parseRelativeOffsetMs(`${dateStr} ${timeStr}`);
  if (relativeMs !== null) {
    return new Date(ref.getTime() + relativeMs);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return applyTime(new Date(`${raw}T00:00:00`), time);
  }

  const dotted = raw.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
  if (dotted) {
    const day = Number(dotted[1]);
    const month = Number(dotted[2]) - 1;
    let year = dotted[3] ? Number(dotted[3]) : ref.getFullYear();
    if (year < 100) year += 2000;
    return applyTime(new Date(year, month, day), time);
  }

  if (raw === 'dzisiaj' || raw === 'dziś') {
    return applyTime(new Date(ref), time);
  }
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

  const monthMatch = raw.match(
    /(\d{1,2})\s+(stycznia|styczeń|lutego|luty|marca|marzec|kwietnia|kwiecień|maja|maj|czerwca|czerwiec|lipca|lipiec|sierpnia|sierpień|września|wrzesień|października|październik|listopada|listopad|grudnia|grudzień)/
  );
  if (monthMatch) {
    const day = Number(monthMatch[1]);
    const month = POLISH_MONTHS[monthMatch[2]];
    if (month !== undefined) {
      let year = ref.getFullYear();
      const candidate = new Date(year, month, day);
      if (candidate < new Date(ref.getFullYear(), ref.getMonth(), ref.getDate())) {
        year += 1;
      }
      return applyTime(new Date(year, month, day), time);
    }
  }

  const weekdayKey = Object.keys(POLISH_WEEKDAYS).find((key) => raw.includes(key));
  if (weekdayKey) {
    const next = applyTime(nextWeekday(ref, POLISH_WEEKDAYS[weekdayKey]), time);
    if (next.getTime() <= ref.getTime()) {
      next.setDate(next.getDate() + 7);
    }
    return next;
  }

  return applyTime(new Date(ref), time);
}

export function normalizeReminderSchedule(
  dateStr: string,
  timeStr: string,
  reference: Date = new Date()
): { date: string; time: string } {
  const due = parseReminderDueAt(dateStr, timeStr, reference) || reference;
  return {
    date: formatDateYMD(due),
    time: padTime(`${due.getHours()}:${String(due.getMinutes()).padStart(2, '0')}`),
  };
}

export function getReminderDueAt(reminder: ReminderItem): Date | null {
  const parsed = Date.parse(reminder.createdAt);
  const reference = Number.isNaN(parsed) ? new Date() : new Date(parsed);
  return parseReminderDueAt(reminder.date, reminder.time, reference);
}

export function isReminderDue(reminder: ReminderItem, now: Date = new Date()): boolean {
  if (reminder.status !== 'active') return false;
  const due = getReminderDueAt(reminder);
  if (!due) return false;
  return due.getTime() <= now.getTime();
}

export function snoozeReminderByMinutes(reminder: ReminderItem, minutes: number): ReminderItem {
  const next = new Date(Date.now() + minutes * 60 * 1000);
  return {
    ...reminder,
    date: formatDateYMD(next),
    time: padTime(`${next.getHours()}:${String(next.getMinutes()).padStart(2, '0')}`),
    status: 'active',
  };
}

export function requestReminderNotifications() {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'default') {
    void Notification.requestPermission();
  }
}

export function showDesktopReminder(reminder: ReminderItem) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification('Przypomnienie', {
      body: `${reminder.title} · ${reminder.time}`,
      tag: reminder.id,
    });
  } catch {
    // Notifications can fail in unsupported environments.
  }
}
