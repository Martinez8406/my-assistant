const PREFIX = 'my_assistant';

const LEGACY_KEYS = [
  'my_assistant_messages',
  'my_assistant_memories',
  'my_assistant_tasks',
  'my_assistant_reminders',
  'my_assistant_call_logs',
  'my_assistant_busy_state',
  'my_assistant_voice_enabled',
  'my_assistant_voice_id',
];

export function scopedKey(userId: string, name: string) {
  return `${PREFIX}.${userId}.${name}`;
}

export function readScoped<T>(userId: string, name: string, fallback: T): T {
  if (!userId) return fallback;
  try {
    const raw = localStorage.getItem(scopedKey(userId, name));
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeScoped(userId: string, name: string, value: unknown) {
  if (!userId) return;
  localStorage.setItem(scopedKey(userId, name), JSON.stringify(value));
}

export function clearPrivateClientData() {
  const toRemove: string[] = [...LEGACY_KEYS];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && key.startsWith(`${PREFIX}.`)) toRemove.push(key);
  }
  for (const key of new Set(toRemove)) {
    localStorage.removeItem(key);
  }
}
