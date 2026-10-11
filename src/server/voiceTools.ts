import { Type, type FunctionDeclaration } from '@google/genai';
import { MemoryItem, TaskItem, ReminderItem, VoiceMappedNote } from '../types';
import {
  formatDateYMD,
  normalizeReminderSchedule,
  padTime,
  parseRelativeOffsetMs,
} from '../utils/reminderSchedule';

export type { VoiceMappedNote, VoiceNoteType } from '../types';

export interface VoiceFunctionCall {
  name: string;
  args: Record<string, unknown>;
}

const MEMORY_CATEGORIES = ['person', 'location', 'code_pin', 'date', 'general'] as const;

export function buildVoiceFunctions(): FunctionDeclaration[] {
  return [
    {
      name: 'addToMemory',
      description:
        'Zapisz fakt w pamięci asystenta. Używaj po komendzie w stylu: „dodaj do pamięci”, „zapamiętaj”, „zapisz”.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          content: {
            type: Type.STRING,
            description: 'Sam fakt do zapisania, bez słów „zapamiętaj” / „w pamięci”.',
          },
          category: {
            type: Type.STRING,
            description: 'person | location | code_pin | date | general',
          },
        },
        required: ['content'],
      },
    },
    {
      name: 'addTask',
      description:
        'Dodaj zadanie do listy. Używaj po komendzie w stylu: „dodaj zadanie”, „nowe zadanie”, „do zrobienia”.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Krótki tytuł zadania' },
          description: { type: Type.STRING, description: 'Opcjonalny opis' },
          dueDate: { type: Type.STRING, description: 'Termin, np. dzisiaj, jutro, 2026-10-12' },
        },
        required: ['title'],
      },
    },
    {
      name: 'addReminder',
      description:
        'Ustaw przypomnienie lub alarm. Używaj po komendzie w stylu: „ustaw przypomnienie”, „przypomnij mi”, „ustaw alarm”.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Treść przypomnienia' },
          date: {
            type: Type.STRING,
            description: 'Data YYYY-MM-DD albo dzisiaj/jutro/pojutrze',
          },
          time: { type: Type.STRING, description: 'Godzina HH:mm' },
        },
        required: ['title'],
      },
    },
    {
      name: 'completeTask',
      description: 'Oznacz istniejące zadanie jako wykonane.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          taskId: { type: Type.STRING, description: 'ID zadania z listy kontekstu, jeśli znane' },
          title: { type: Type.STRING, description: 'Tytuł zadania, gdy brak ID' },
        },
      },
    },
    {
      name: 'replyToUser',
      description:
        'Krótka odpowiedź po polsku: potwierdzenie zapisu, odpowiedź na pytanie o pamięć/zadania/plan dnia albo zwykły chat. Wołaj zawsze, także razem z innymi funkcjami.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          message: { type: Type.STRING, description: 'Odpowiedź do użytkownika po polsku' },
        },
        required: ['message'],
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

Aktualny czas: ${input.currentTime}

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
- „zrobiłem…”, „oznacz jako wykonane…” → completeTask (użyj taskId z listy, jeśli pasuje)
- pytanie o zapisaną rzecz, listę zadań albo plan dnia → tylko replyToUser (nie zapisuj nowej pamięci)
- powitanie / luźna rozmowa → tylko replyToUser
- kilka komend w jednym nagraniu → wywołaj kilka funkcji
- zawsze wywołaj też replyToUser z krótkim potwierdzeniem albo odpowiedzią

ZASADY:
- Nie zgaduj addToMemory, jeśli użytkownik nie prosi o zapis.
- W addToMemory.content zapisuj TYLKO fakt.
- W addReminder.date użyj YYYY-MM-DD względem aktualnego czasu; time jako HH:mm. „Za 10 minut” przelicz na konkretną godzinę.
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
      return {
        type: 'TASK',
        content: title,
        metadata: {
          description: asString(args.description) || undefined,
          dueDate: asString(args.dueDate) || undefined,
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
          : normalizeReminderSchedule(asString(args.date) || 'dzisiaj', asString(args.time) || '10:00', now);
      return {
        type: 'REMINDER',
        content: title,
        metadata: {
          date: schedule.date,
          time: schedule.time,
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
    if (note.type === 'TASK_COMPLETE') parts.push(`Oznaczyłem jako zrobione: ${note.content}.`);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim() || 'Przyjąłem.';
}
