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
  niedziele: 0,
  poniedzialek: 1,
  wtorek: 2,
  sroda: 3,
  srode: 3,
  srody: 3,
  czwartek: 4,
  piatek: 5,
  sobota: 6,
  sobote: 6,
};

const WEEKDAY_NAMES_PL = [
  'niedziela',
  'poniedziałek',
  'wtorek',
  'środa',
  'czwartek',
  'piątek',
  'sobota',
];

export function foldPl(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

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

export function resolveTimeFromText(text: string): string | null {
  const folded = foldPl(text);
  if (!folded.trim()) return null;
  if (/\bza\s+\d+\s*(?:minut|min\.?|godzin)/i.test(folded) || /za\s+pol\s+godziny/i.test(folded)) {
    return null;
  }

  const withColon =
    folded.match(/\bo\s+(\d{1,2})[:.](\d{2})\b/) ||
    folded.match(/\bna\s+(\d{1,2}):(\d{2})\b/) ||
    folded.match(/\b(\d{1,2}):(\d{2})\b/);
  if (withColon) return padTime(`${withColon[1]}:${withColon[2]}`);

  const hourWord = folded.match(/\b(?:o|na)\s+godzinie\s+(\d{1,2})\b/);
  if (hourWord) return padTime(`${hourWord[1]}:00`);

  const hourOnly = folded.match(/\b(?:o|na)\s+(\d{1,2})(?![:.\d/])/);
  if (hourOnly) {
    const hour = Number(hourOnly[1]);
    if (hour >= 0 && hour <= 23) return padTime(`${hour}:00`);
  }

  return null;
}

export function formatDueLabel(date?: string | null, time?: string | null): string | undefined {
  const day = String(date || '').trim();
  if (!day) return undefined;
  const clock = String(time || '').trim();
  return clock ? `${day} o ${clock}` : day;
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

/** Next calendar day matching weekday. Today counts if it already is that weekday. */
export function nextCalendarWeekday(from: Date, weekday: number): Date {
  const next = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const delta = (weekday - next.getDay() + 7) % 7;
  next.setDate(next.getDate() + delta);
  return next;
}

export function formatAssistantClock(now: Date = new Date()): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
  const upcoming: string[] = [];
  for (let offset = 0; offset <= 7; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    upcoming.push(`${WEEKDAY_NAMES_PL[day.getDay()]} ${formatDateYMD(day)}`);
  }
  return `Dziś jest ${WEEKDAY_NAMES_PL[now.getDay()]}, ${formatDateYMD(now)}, godz. ${padTime(`${now.getHours()}:${now.getMinutes()}`)} (${tz}). Kalendarz: ${upcoming.join(', ')}. „W najbliższą środę” oznacza najbliższą środę z tej listy, nie zgaduj.`;
}

/**
 * Resolve a due date from the user's utterance. Weekday phrases beat a model-guessed YYYY-MM-DD.
 */
export function resolveDueDateFromText(text: string, reference: Date = new Date()): string | null {
  const folded = foldPl(text);
  if (!folded.trim()) return null;

  const weekdayKey = Object.keys(POLISH_WEEKDAYS).find((key) =>
    new RegExp(`(^|[^a-z])${key}([^a-z]|$)`).test(folded)
  );
  const hasRelative = /\b(pojutrze|jutro|dzisiaj|dzis)\b/.test(folded);
  const iso = folded.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const dotted = folded.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b/);

  if (weekdayKey && !dotted && !iso) {
    return formatDateYMD(nextCalendarWeekday(reference, POLISH_WEEKDAYS[weekdayKey]));
  }

  if (hasRelative && !dotted && !iso) {
    if (/\bpojutrze\b/.test(folded)) {
      const next = new Date(reference);
      next.setDate(next.getDate() + 2);
      return formatDateYMD(next);
    }
    if (/\bjutro\b/.test(folded)) {
      const next = new Date(reference);
      next.setDate(next.getDate() + 1);
      return formatDateYMD(next);
    }
    if (/\b(dzisiaj|dzis)\b/.test(folded)) {
      return formatDateYMD(reference);
    }
  }

  if (iso) return iso[1];
  if (dotted) {
    const day = Number(dotted[1]);
    const month = Number(dotted[2]) - 1;
    let year = dotted[3] ? Number(dotted[3]) : reference.getFullYear();
    if (year < 100) year += 2000;
    const parsed = new Date(year, month, day);
    if (parsed.getMonth() !== month || parsed.getDate() !== day) return null;
    return formatDateYMD(parsed);
  }

  if (weekdayKey) {
    return formatDateYMD(nextCalendarWeekday(reference, POLISH_WEEKDAYS[weekdayKey]));
  }

  return null;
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

  const foldedRaw = foldPl(raw);
  const weekdayKey = Object.keys(POLISH_WEEKDAYS).find((key) => foldedRaw.includes(key));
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

export function matchReminder(
  reminders: ReminderItem[],
  query?: string,
  reminderId?: string
): ReminderItem | undefined {
  const pool = reminders.filter((reminder) => reminder.status !== 'dismissed');
  if (reminderId) {
    const byId = pool.find((reminder) => reminder.id === reminderId);
    if (byId) return byId;
  }

  const needle = foldPl(query || '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const active = pool.filter((reminder) => reminder.status === 'active');
  if (!needle) {
    if (active.length === 1) return active[0];
    if (pool.length === 1) return pool[0];
    return undefined;
  }

  const stop = new Set([
    'przypomnienie',
    'przypomnienia',
    'alarm',
    'alarmu',
    'przesun',
    'przeloz',
    'dopisz',
    'dodaj',
    'zmien',
    'godzine',
    'termin',
    'dzisiaj',
    'dzis',
    'jutro',
    'pojutrze',
  ]);
  const words = needle.split(' ').filter((word) => word.length > 2 && !stop.has(word));
  const scored = pool
    .map((reminder) => {
      const title = foldPl(reminder.title);
      let score = 0;
      if (title.includes(needle) || needle.includes(title)) score += 10;
      for (const word of words) {
        if (title.includes(word)) score += 3;
      }
      return { reminder, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.reminder;
}

export function appendReminderTitle(title: string, extra: string): string {
  const add = extra.replace(/\s+/g, ' ').trim();
  const base = title.replace(/\s+/g, ' ').trim();
  if (!add) return base;
  if (foldPl(base).includes(foldPl(add))) return base;
  const clipped = add.replace(/^[—–-]\s*/, '');
  const body = clipped.charAt(0).toLowerCase() + clipped.slice(1);
  return `${base.replace(/[. ]+$/, '')} — ${body}`;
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
