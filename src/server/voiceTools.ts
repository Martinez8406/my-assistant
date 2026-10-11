import { MemoryItem, TaskItem, ReminderItem, VoiceMappedNote } from '../types';
import {
  formatDateYMD,
  formatDueLabel,
  normalizeReminderSchedule,
  padTime,
  parseRelativeOffsetMs,
  resolveDueDateFromText,
  resolveTimeFromText,
} from '../utils/reminderSchedule';

export type { VoiceMappedNote, VoiceNoteType } from '../types';

export interface VoiceFunctionCall {
  name: string;
  args: Record<string, unknown>;
}

const MEMORY_CATEGORIES = ['person', 'location', 'code_pin', 'date', 'general'] as const;

export function buildOpenAiVoiceTools() {
  return [
    {
      type: 'function' as const,
      function: {
        name: 'addToMemory',
        description:
          'Zapisz fakt w pamięci asystenta. Używaj po komendzie w stylu: „dodaj do pamięci”, „zapamiętaj”, „zapisz”.',
        parameters: {
          type: 'object',
          properties: {
            content: {
              type: 'string',
              description: 'Sam fakt do zapisania, bez słów „zapamiętaj” / „w pamięci”.',
            },
            category: {
              type: 'string',
              description: 'person | location | code_pin | date | general',
            },
          },
          required: ['content'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'addTask',
        description:
          'Dodaj zadanie do listy. Używaj po komendzie w stylu: „dodaj zadanie”, „nowe zadanie”, „do zrobienia”.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Krótki tytuł zadania' },
            description: { type: 'string', description: 'Opcjonalny opis' },
            dueDate: { type: 'string', description: 'Termin YYYY-MM-DD, np. 2026-10-14' },
            dueTime: { type: 'string', description: 'Godzina HH:mm, np. 14:00 gdy użytkownik podał godzinę' },
          },
          required: ['title'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'addReminder',
        description:
          'Ustaw przypomnienie lub alarm. Używaj po komendzie w stylu: „ustaw przypomnienie”, „przypomnij mi”, „ustaw alarm”.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Treść przypomnienia' },
            date: {
              type: 'string',
              description: 'Data YYYY-MM-DD albo dzisiaj/jutro/pojutrze',
            },
            time: { type: 'string', description: 'Godzina HH:mm' },
          },
          required: ['title'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'updateReminder',
        description:
          'Przesuń istniejący alarm albo dopisz treść do przypomnienia. Nie twórz nowego. Używaj po: „przesuń alarm”, „przełóż przypomnienie”, „dopisz do przypomnienia”, „dodaj do tego przypomnienia”.',
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Fragment tytułu istniejącego przypomnienia, np. „mechanik”',
            },
            reminderId: { type: 'string', description: 'ID z listy kontekstu, jeśli znane' },
            date: { type: 'string', description: 'Nowa data YYYY-MM-DD gdy przesuwasz' },
            time: { type: 'string', description: 'Nowa godzina HH:mm gdy przesuwasz' },
            append: {
              type: 'string',
              description: 'Tekst do dopisania do tytułu, bez powtarzania starego tytułu',
            },
          },
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'completeTask',
        description: 'Oznacz istniejące zadanie jako wykonane.',
        parameters: {
          type: 'object',
          properties: {
            taskId: { type: 'string', description: 'ID zadania z listy kontekstu, jeśli znane' },
            title: { type: 'string', description: 'Tytuł zadania, gdy brak ID' },
          },
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'replyToUser',
        description:
          'Krótka odpowiedź po polsku: potwierdzenie zapisu, odpowiedź na pytanie o pamięć/zadania/plan dnia albo zwykły chat. Wołaj zawsze, także razem z innymi funkcjami.',
        parameters: {
          type: 'object',
          properties: {
            message: { type: 'string', description: 'Odpowiedź do użytkownika po polsku' },
          },
          required: ['message'],
        },
      },
    },
  ];
}

export function buildVoiceSystemInstruction(input: {
  currentTime: string;
  memories: MemoryItem[];
  tasks: TaskItem[];
  reminders: ReminderItem[];
}): string {
  return `Jesteś "My Assistant" — osobistym sekretarzem. Dostajesz transkrypcję nagrania głosowego po polsku.

JĘZYK: odpowiadaj wyłącznie po polsku. Pole message w replyToUser zawsze po polsku.

Styl: zwięzły, konkretny, naturalny.

Aktualny czas i kalendarz:
${input.currentTime}

Daty „w poniedziałek / w najbliższą środę / jutro” bierz wyłącznie z kalendarza powyżej. Nie zgaduj.

Pamięć:
${JSON.stringify(input.memories, null, 2)}

Zadania:
${JSON.stringify(input.tasks, null, 2)}

Przypomnienia:
${JSON.stringify(input.reminders, null, 2)}

MAPOWANIE INTENCJI → FUNKCJE:
- „dodaj do pamięci…”, „zapamiętaj…”, „zapisz…” → addToMemory
- „dodaj zadanie…”, „nowe zadanie…”, „do zrobienia…” → addTask
- „ustaw przypomnienie…”, „przypomnij mi…”, „ustaw alarm…”, „zbudź mnie…” → addReminder
- „przesuń alarm…”, „przełóż przypomnienie…”, „zmień godzinę alarmu…”, „dopisz do przypomnienia…”, „dodaj do tego przypomnienia…” → updateReminder (NIGDY addReminder)
- „zrobiłem…”, „oznacz jako wykonane…” → completeTask (użyj taskId z listy, jeśli pasuje)
- pytanie o zapisaną rzecz, listę zadań albo plan dnia → tylko replyToUser (nie zapisuj nowej pamięci)
- powitanie / luźna rozmowa → tylko replyToUser
- kilka komend w jednym nagraniu → wywołaj kilka funkcji
- zawsze wywołaj też replyToUser z krótkim potwierdzeniem albo odpowiedzią

ZASADY:
- dueDate dla „w najbliższą środę” bierz z kalendarza powyżej.
- Jeśli pada godzina („o 14”, „o 14:00”), ustaw dueTime / time.
- Nie zgaduj addToMemory, jeśli użytkownik nie prosi o zapis.
- W addToMemory.content zapisuj TYLKO fakt.
- W addReminder.date użyj YYYY-MM-DD względem aktualnego czasu; time jako HH:mm. „Za 10 minut” przelicz na konkretną godzinę.
- Gdy jest tylko jedno aktywne przypomnienie, „przesuń alarm na 16:00” dotyczy jego — updateReminder bez query.
- W updateReminder.append wpisuj TYLKO nowy dopisek, nie cały stary tytuł.
- Przy listach i planie dnia bez checkboxów i emoji statusu.
- Nie otaczaj całej odpowiedzi cudzysłowami.`;
}

function asString(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function asCategory(value: unknown): MemoryItem['category'] {
  const raw = asString(value).toLowerCase();
  return MEMORY_CATEGORIES.includes(raw as (typeof MEMORY_CATEGORIES)[number])
    ? (raw as MemoryItem['category'])
    : 'general';
}

export function mapFunctionCallToNote(
  name: string,
  args: Record<string, unknown>,
  transcript: string,
  now: Date = new Date()
): VoiceMappedNote | null {
  switch (name) {
    case 'addToMemory': {
      const content = asString(args.content);
      if (!content) return null;
      return {
        type: 'MEMORY',
        content,
        metadata: { category: asCategory(args.category) },
      };
    }
    case 'addTask': {
      const title = asString(args.title);
      if (!title) return null;
      const dueDate = resolveDueDateFromText(transcript, now) || asString(args.dueDate) || undefined;
      const dueTime = resolveTimeFromText(transcript) || asString(args.dueTime) || undefined;
      return {
        type: 'TASK',
        content: title,
        metadata: {
          description: asString(args.description) || undefined,
          dueDate: formatDueLabel(dueDate, dueTime) || dueDate,
          dueTime,
        },
      };
    }
    case 'addReminder': {
      const title = asString(args.title);
      if (!title) return null;
      const relativeMs = parseRelativeOffsetMs(`${transcript} ${asString(args.date)} ${asString(args.time)}`);
      const schedule =
        relativeMs !== null
          ? {
              date: formatDateYMD(new Date(now.getTime() + relativeMs)),
              time: padTime(
                `${new Date(now.getTime() + relativeMs).getHours()}:${new Date(now.getTime() + relativeMs).getMinutes()}`
              ),
            }
          : normalizeReminderSchedule(
              resolveDueDateFromText(transcript, now) || asString(args.date) || 'dzisiaj',
              resolveTimeFromText(transcript) || asString(args.time) || '10:00',
              now
            );
      return {
        type: 'REMINDER',
        content: title,
        metadata: {
          date: schedule.date,
          time: schedule.time,
        },
      };
    }
    case 'updateReminder': {
      const query = asString(args.query);
      const reminderId = asString(args.reminderId);
      const append = asString(args.append);
      const relativeMs = parseRelativeOffsetMs(`${transcript} ${asString(args.date)} ${asString(args.time)}`);
      const hasNewTime = Boolean(resolveTimeFromText(transcript) || asString(args.time) || relativeMs !== null);
      const hasNewDate = Boolean(resolveDueDateFromText(transcript, now) || asString(args.date) || relativeMs !== null);
      if (!query && !reminderId && !append && !hasNewTime && !hasNewDate) return null;
      const schedule =
        relativeMs !== null
          ? {
              date: formatDateYMD(new Date(now.getTime() + relativeMs)),
              time: padTime(
                `${new Date(now.getTime() + relativeMs).getHours()}:${new Date(now.getTime() + relativeMs).getMinutes()}`
              ),
            }
          : {
              date: resolveDueDateFromText(transcript, now) || asString(args.date) || undefined,
              time: resolveTimeFromText(transcript) || asString(args.time) || undefined,
            };
      return {
        type: 'REMINDER_UPDATE',
        content: query || append || 'Przypomnienie',
        metadata: {
          reminderId: reminderId || undefined,
          date: schedule.date,
          time: schedule.time ? padTime(schedule.time) : undefined,
          append: append || undefined,
        },
      };
    }
    case 'completeTask': {
      const title = asString(args.title);
      const taskId = asString(args.taskId);
      if (!title && !taskId) return null;
      return {
        type: 'TASK_COMPLETE',
        content: title || 'Zadanie',
        metadata: { taskId: taskId || undefined },
      };
    }
    case 'replyToUser': {
      const content = asString(args.message);
      if (!content) return null;
      return { type: 'REPLY', content };
    }
    default:
      return null;
  }
}

export function mapFunctionCallsToNotes(
  calls: VoiceFunctionCall[],
  transcript: string,
  now: Date = new Date()
): VoiceMappedNote[] {
  return calls
    .map((call) => mapFunctionCallToNote(call.name, call.args, transcript, now))
    .filter((note): note is VoiceMappedNote => !!note && !!note.content.trim());
}

export function buildVoiceReply(notes: VoiceMappedNote[]): string {
  const spoken = notes.find((note) => note.type === 'REPLY')?.content.trim();
  if (spoken) return spoken;

  const parts: string[] = [];
  for (const note of notes) {
    if (note.type === 'MEMORY') parts.push(`Zapamiętałem: ${note.content}.`);
    if (note.type === 'TASK') parts.push(`Dodałem zadanie: ${note.content}.`);
    if (note.type === 'REMINDER') {
      parts.push(
        `Ustawiłem przypomnienie na ${note.metadata?.date || ''} o ${note.metadata?.time || ''}: ${note.content}.`
      );
    }
    if (note.type === 'REMINDER_UPDATE') {
      parts.push(
        `Zaktualizowałem przypomnienie${note.metadata?.time ? ` na ${note.metadata.date || ''} o ${note.metadata.time}` : ''}.`
      );
    }
    if (note.type === 'TASK_COMPLETE') parts.push(`Oznaczyłem jako zrobione: ${note.content}.`);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim() || 'Przyjąłem.';
}
