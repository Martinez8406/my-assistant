import { MemoryItem, TaskItem, ReminderItem, ChatMessage, ActionMetadata, VoiceMappedNote } from '../types';
import { appendReminderTitle, formatAssistantClock, formatDateYMD, formatDueLabel, foldPl, matchReminder, normalizeReminderSchedule, padTime, parseRelativeOffsetMs, resolveDueDateFromText, resolveTimeFromText } from '../utils/reminderSchedule';

export interface ProcessResult {
  reply: string;
  intent: string;
  newMemory?: MemoryItem;
  newTask?: TaskItem;
  newReminder?: ReminderItem;
  newMemories?: MemoryItem[];
  newTasks?: TaskItem[];
  newReminders?: ReminderItem[];
  completedTaskId?: string;
  completedTaskIds?: string[];
  updatedReminders?: Array<{
    id: string;
    patch: Partial<Pick<ReminderItem, 'title' | 'date' | 'time' | 'status'>>;
  }>;
  actionMeta?: ActionMetadata;
}

function newEntityId(prefix: string): string {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${id}`;
}

function matchTaskId(tasks: TaskItem[], note: VoiceMappedNote): string | undefined {
  if (note.metadata?.taskId && tasks.some((task) => task.id === note.metadata?.taskId)) {
    return note.metadata.taskId;
  }
  const needle = note.content.toLowerCase();
  if (!needle) return undefined;
  const found = tasks.find((task) => {
    if (task.status !== 'pending') return false;
    const title = task.title.toLowerCase();
    return title.includes(needle) || needle.includes(title);
  });
  return found?.id;
}

function applyReminderPatch(
  found: ReminderItem,
  input: { date?: string; time?: string; append?: string; originalInput: string }
): {
  reminder: ReminderItem;
  update: { id: string; patch: Partial<Pick<ReminderItem, 'title' | 'date' | 'time' | 'status'>> };
  reply: string;
} {
  let date = found.date;
  let time = found.time;
  const relativeMs = parseRelativeOffsetMs(input.originalInput);
  if (relativeMs !== null) {
    const due = new Date(Date.now() + relativeMs);
    date = formatDateYMD(due);
    time = padTime(`${due.getHours()}:${due.getMinutes()}`);
  } else {
    const nextDate = resolveDueDateFromText(input.originalInput) || input.date;
    const nextTime = resolveTimeFromText(input.originalInput) || input.time;
    if (nextDate && nextTime) {
      const schedule = normalizeReminderSchedule(nextDate, nextTime);
      date = schedule.date;
      time = schedule.time;
    } else if (nextDate) {
      date = normalizeReminderSchedule(nextDate, time).date;
    } else if (nextTime) {
      time = padTime(nextTime);
    }
  }

  const title = appendReminderTitle(found.title, input.append || '');
  const reminder: ReminderItem = { ...found, title, date, time, status: 'active' };
  const moved = date !== found.date || time !== found.time;
  const parts = [
    moved ? `Przesunąłem alarm na ${date} o ${time}` : '',
    input.append ? `Dopisałem do przypomnienia` : '',
  ].filter(Boolean);
  const reply = `${parts.join('. ') || 'Zaktualizowałem przypomnienie'}: „${title}”.`;

  return {
    reminder,
    update: { id: found.id, patch: { title, date, time, status: 'active' } },
    reply,
  };
}

function isReminderUpdateCommand(text: string): boolean {
  const folded = foldPl(text);
  return (
    /\b(przesun|przesunac|przeloz|zmien (godzine|termin|date|alarm|przypomnienie))\b/.test(folded) ||
    /\b(dopisz|uzupelnij)\b/.test(folded) ||
    /\bdodaj do (tego )?(przypomnienia|alarmu)\b/.test(folded)
  );
}

function extractAppendText(text: string): string {
  if (!/\b(dopisz|uzupełnij|dodaj do (?:tego )?(?:przypomnienia|alarmu))\b/i.test(text)) {
    return '';
  }
  const afterZe = text.match(/\b(?:że|żeby)\s+(.+)/i);
  const raw = afterZe?.[1] || text.replace(/^.*?(?:dopisz|uzupełnij|dodaj do (?:tego )?(?:przypomnienia|alarmu))\s*/i, '');
  return raw
    .replace(/^(do\s+(?:przypomnienia|alarmu)\s*)/i, '')
    .replace(/^(o\s+)/i, '')
    .replace(/\b(dzisiaj|dziś|jutro|pojutrze)\b/gi, '')
    .replace(/\b(?:o|na)\s+\d{1,2}(?::\d{2})?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function reminderUpdateQuery(text: string): string {
  return foldPl(text)
    .replace(
      /\b(przesun|przesunac|przeloz|zmien|dopisz|uzupelnij|dodaj do|tego|przypomnienie|przypomnienia|alarm|alarmu|godzine|termin|na|o|ze|zeby)\b/g,
      ' '
    )
    .replace(/\b(dzisiaj|dzis|jutro|pojutrze)\b/g, ' ')
    .replace(/\b\d{1,2}([:.]\d{2})?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function materializeVoiceNotes(
  notes: VoiceMappedNote[],
  tasks: TaskItem[],
  replyFallback: string,
  reminders: ReminderItem[] = []
): ProcessResult {
  const newMemories: MemoryItem[] = [];
  const newTasks: TaskItem[] = [];
  const newReminders: ReminderItem[] = [];
  const completedTaskIds: string[] = [];
  const updatedReminders: ProcessResult['updatedReminders'] = [];
  let actionMeta: ActionMetadata | undefined;
  let intent = 'GENERAL_CHAT';

  for (const note of notes) {
    if (note.type === 'MEMORY' && note.content.trim()) {
      const memory: MemoryItem = {
        id: newEntityId('mem'),
        content: normalizeMemoryFact(note.content),
        category: note.metadata?.category || 'general',
        createdAt: new Date().toISOString(),
        source: 'voice',
      };
      newMemories.push(memory);
      intent = 'ADD_MEMORY';
      actionMeta = { type: 'memory_added', title: 'Zapisano w pamięci', data: memory };
    }

    if (note.type === 'TASK' && note.content.trim()) {
      const task: TaskItem = {
        id: newEntityId('task'),
        title: note.content.charAt(0).toUpperCase() + note.content.slice(1),
        description: note.metadata?.description,
        status: 'pending',
        createdAt: new Date().toISOString(),
        dueDate: note.metadata?.dueDate,
        dueTime: note.metadata?.dueTime || note.metadata?.time,
      };
      newTasks.push(task);
      intent = 'ADD_TASK';
      actionMeta = { type: 'task_added', title: 'Dodano nowe zadanie', data: task };
    }

    if (note.type === 'REMINDER' && note.content.trim()) {
      const reminder: ReminderItem = {
        id: newEntityId('rem'),
        title: note.content,
        date: note.metadata?.date || formatDateYMD(new Date()),
        time: padTime(note.metadata?.time || '10:00'),
        status: 'active',
        createdAt: new Date().toISOString(),
      };
      newReminders.push(reminder);
      intent = 'ADD_REMINDER';
      actionMeta = { type: 'reminder_added', title: 'Ustawiono przypomnienie', data: reminder };
    }

    if (note.type === 'REMINDER_UPDATE') {
      const found = matchReminder(reminders, note.content, note.metadata?.reminderId);
      if (found) {
        const next = applyReminderPatch(found, {
          date: note.metadata?.date,
          time: note.metadata?.time,
          append: note.metadata?.append,
          originalInput: `${note.content} ${note.metadata?.date || ''} ${note.metadata?.time || ''} ${note.metadata?.append || ''}`,
        });
        updatedReminders.push(next.update);
        intent = 'UPDATE_REMINDER';
        actionMeta = {
          type: 'reminder_updated',
          title: 'Zaktualizowano przypomnienie',
          data: next.reminder,
        };
      }
    }

    if (note.type === 'TASK_COMPLETE') {
      const taskId = matchTaskId(tasks, note);
      if (taskId && !completedTaskIds.includes(taskId)) {
        completedTaskIds.push(taskId);
        intent = 'COMPLETE_TASK';
        actionMeta = { type: 'task_completed', title: 'Zadanie wykonane' };
      }
    }
  }

  const replyNote = notes.find((note) => note.type === 'REPLY')?.content.trim();
  const reply = sanitizeMemoryReply(replyNote || replyFallback || 'Przyjąłem.');

  return {
    reply,
    intent,
    newMemory: newMemories[0],
    newTask: newTasks[0],
    newReminder: newReminders[0],
    newMemories,
    newTasks,
    newReminders,
    completedTaskId: completedTaskIds[0],
    completedTaskIds,
    updatedReminders: updatedReminders.length ? updatedReminders : undefined,
    actionMeta,
  };
}

// Client-side + Server AI processor
export async function processAssistantMessage(
  userText: string,
  memories: MemoryItem[],
  tasks: TaskItem[],
  reminders: ReminderItem[],
  history: ChatMessage[]
): Promise<ProcessResult> {
  const trimmed = userText.trim();

  // 1. Try calling the backend Gemini API
  try {
    const { authHeaders } = await import('./supabaseClient');
    const response = await fetch('/api/assistant/process', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({
        userMessage: trimmed,
        memories,
        tasks,
        reminders,
        conversationHistory: history.slice(-6).map((m) => ({ sender: m.sender, text: m.text })),
        currentTime: formatAssistantClock(),
      }),
    });

    if (response.ok) {
      const data = await response.json();
      if (!data.useFallback && data.reply) {
        return handleGeminiResponse(data, userText, reminders);
      }
    }
  } catch (err) {
    console.debug('Backend API request failed, using intelligent local engine:', err);
  }

  // 2. Local Intelligent Fallback Engine (fully offline and instantaneous)
  return processLocalAssistantMessage(trimmed, memories, tasks, reminders, history);
}

function extractReminderTitle(text: string): string {
  let title = text
    .replace(/^(przypomnij(?:\s+mi)?|ustaw\s+alarm|włącz\s+alarm|zbudź\s+mnie|obudź\s+mnie)\s*/i, '')
    .replace(/\b(dzisiaj|dziś|jutro|pojutrze)\b/gi, '')
    .replace(/\b(?:o|na)\s+\d{1,2}(?::\d{2})?\b/gi, '')
    .replace(/\bza\s+(?:\d+\s*(?:minut[yę]?|min\.?|godzin[yę]?|h)|pół\s+godziny|(?:jedną\s+)?godzinę)\b/gi, '')
    .replace(/\bw\s+(?:poniedziałek|wtorek|środę|czwartek|piątek|sobotę|niedzielę)\b/gi, '')
    .replace(/^(żebym|żeby|o|że|na)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) return 'Przypomnienie';
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function parseReminderDateFromText(text: string): string {
  const lower = text.toLowerCase();
  if (/\bpojutrze\b/.test(lower)) return 'pojutrze';
  if (/\bjutro\b/.test(lower)) return 'jutro';
  if (/\b(?:dzisiaj|dziś)\b/.test(lower)) return 'dzisiaj';
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const weekday = lower.match(/\b(poniedziałek|wtorek|środę|czwartek|piątek|sobotę|niedzielę)\b/);
  if (weekday) return weekday[1];
  return 'dzisiaj';
}

function buildReminderResult(title: string, date: string, time: string): ProcessResult {
  const schedule = normalizeReminderSchedule(date, time);
  const newReminder: ReminderItem = {
    id: 'rem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    title: title || 'Przypomnienie',
    date: schedule.date,
    time: schedule.time,
    status: 'active',
    createdAt: new Date().toISOString(),
  };

  return {
    intent: 'ADD_REMINDER',
    reply: `Ustawiłem alarm na ${schedule.date} o ${schedule.time}: "${newReminder.title}". O tej godzinie pojawi się przypomnienie.`,
    newReminder,
    actionMeta: {
      type: 'reminder_added',
      title: 'Ustawiono przypomnienie',
      data: newReminder,
    },
  };
}

function handleGeminiResponse(data: any, originalInput: string, reminders: ReminderItem[] = []): ProcessResult {
  const result: ProcessResult = {
    reply: sanitizeMemoryReply(String(data.reply || '')),
    intent: data.intent || 'GENERAL_CHAT',
  };

  const updatePayload = data.extractedReminderUpdate || {};
  const wantsUpdate =
    data.intent === 'UPDATE_REMINDER' ||
    Boolean(updatePayload.append || updatePayload.reminderId || updatePayload.query) ||
    isReminderUpdateCommand(originalInput);

  if (wantsUpdate) {
    const found = matchReminder(
      reminders,
      updatePayload.query || updatePayload.title || reminderUpdateQuery(originalInput),
      updatePayload.reminderId
    );
    if (found) {
      const next = applyReminderPatch(found, {
        date: updatePayload.date || data.extractedReminder?.date,
        time: updatePayload.time || data.extractedReminder?.time,
        append: updatePayload.append,
        originalInput,
      });
      result.intent = 'UPDATE_REMINDER';
      result.updatedReminders = [next.update];
      result.actionMeta = {
        type: 'reminder_updated',
        title: 'Zaktualizowano przypomnienie',
        data: next.reminder,
      };
      if (!result.reply || result.reply === 'Przyjąłem.') {
        result.reply = next.reply;
      }
    } else {
      result.intent = 'UPDATE_REMINDER';
      result.reply =
        result.reply && result.reply !== 'Przyjąłem.'
          ? result.reply
          : 'Nie znalazłem takiego przypomnienia. Powiedz które przesunąć albo do którego dopisać.';
    }
  }

  if (data.extractedMemory?.content) {
    const memory: MemoryItem = {
      id: 'mem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      content: normalizeMemoryFact(data.extractedMemory.content),
      category: data.extractedMemory.category || 'general',
      createdAt: new Date().toISOString(),
      source: 'voice',
    };
    result.newMemory = memory;
    result.actionMeta = {
      type: 'memory_added',
      title: 'Zapisano w pamięci',
      data: memory,
    };
  }

  if (data.extractedTask?.title) {
    const dueDate = resolveDueDateFromText(originalInput) || data.extractedTask.dueDate;
    const dueTime = resolveTimeFromText(originalInput) || data.extractedTask.dueTime;
    const task: TaskItem = {
      id: 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      title: data.extractedTask.title,
      description: data.extractedTask.description,
      status: 'pending',
      createdAt: new Date().toISOString(),
      dueDate: formatDueLabel(dueDate, dueTime) || dueDate,
      dueTime,
    };
    result.newTask = task;
    result.actionMeta = {
      type: 'task_added',
      title: 'Dodano nowe zadanie',
      data: task,
    };
  }

  if (data.extractedReminder?.title && result.intent !== 'UPDATE_REMINDER') {
    const relativeMs = parseRelativeOffsetMs(originalInput);
    const relativeDue = relativeMs !== null ? new Date(Date.now() + relativeMs) : null;
    const schedule = relativeDue
      ? {
          date: formatDateYMD(relativeDue),
          time: padTime(`${relativeDue.getHours()}:${relativeDue.getMinutes()}`),
        }
      : normalizeReminderSchedule(
          resolveDueDateFromText(originalInput) || data.extractedReminder.date || 'dzisiaj',
          resolveTimeFromText(originalInput) || data.extractedReminder.time || '10:00'
        );
    const reminder: ReminderItem = {
      id: 'rem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      title: data.extractedReminder.title,
      date: schedule.date,
      time: schedule.time,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    result.newReminder = reminder;
    result.actionMeta = {
      type: 'reminder_added',
      title: 'Ustawiono przypomnienie',
      data: reminder,
    };
  } else if (result.intent !== 'UPDATE_REMINDER') {
    const looksLikeReminder =
      data.intent === 'ADD_REMINDER' ||
      /(?:przypomnij(?:\s+mi)?|ustaw\s+alarm|włącz\s+alarm|alarm\s+na|zbudź\s+mnie|obudź\s+mnie)/i.test(
        originalInput
      );
    if (looksLikeReminder) {
      const local = processLocalAssistantMessage(originalInput, [], [], reminders, []);
      if (local.newReminder) {
        result.intent = 'ADD_REMINDER';
        result.newReminder = local.newReminder;
        result.actionMeta = local.actionMeta;
        if (!result.reply || result.reply === 'Przyjąłem.') {
          result.reply = local.reply;
        }
      }
    }
  }

  if (data.completedTaskId) {
    result.completedTaskId = data.completedTaskId;
    result.actionMeta = {
      type: 'task_completed',
      title: 'Zadanie wykonane',
    };
  }

  if (data.intent === 'DAY_SUMMARY') {
    result.actionMeta = {
      type: 'day_summary',
      title: 'Podsumowanie dnia',
    };
  }

  return result;
}

// High-precision local Polish NLP parser
export function processLocalAssistantMessage(
  text: string,
  memories: MemoryItem[],
  tasks: TaskItem[],
  reminders: ReminderItem[],
  history: ChatMessage[]
): ProcessResult {
  const lower = text.toLowerCase().trim();

  // Pattern 1: Day summary ("Co mam dzisiaj?", "Co mam jutro?", "Co mam do zrobienia?", "Mój plan")
  if (
    lower.includes('co mam dzisiaj') ||
    lower.includes('co dzisiaj mam') ||
    lower.includes('plan na dzisiaj') ||
    lower.includes('co mam na dzisiaj') ||
    lower.includes('podsumowanie dnia')
  ) {
    const activeTasks = tasks.filter((t) => t.status === 'pending');
    const activeReminders = reminders.filter((r) => r.status === 'active');

    if (activeTasks.length === 0 && activeReminders.length === 0) {
      return {
        intent: 'DAY_SUMMARY',
        reply: 'Dzisiaj masz czysty grafik! Brak zaplanowanych zadań i przypomnień.',
        actionMeta: { type: 'day_summary', title: 'Podsumowanie dnia' },
      };
    }

    const itemsList: string[] = [];
    activeReminders.forEach((r) => itemsList.push(`⏰ Przypomnienie (${r.time || 'w ciągu dnia'}): ${r.title}`));
    activeTasks.forEach((t) => itemsList.push(`Zadanie: ${t.title}${t.dueDate ? ` (termin: ${t.dueDate})` : ''}`));

    const count = itemsList.length;
    const replyText = `Dzisiaj masz ${count} ${count === 1 ? 'rzecz' : count < 5 ? 'rzeczy' : 'rzeczy'}:\n\n` +
      itemsList.map((item, idx) => `${idx + 1}. ${item}`).join('\n');

    return {
      intent: 'DAY_SUMMARY',
      reply: replyText,
      actionMeta: { type: 'day_summary', title: 'Podsumowanie dnia' },
    };
  }

  // Pattern 2: Tasks listing ("Jakie mam zadania?", "Co mam jeszcze do zrobienia?", "Pokaż zadania")
  if (
    lower.includes('jakie mam zadania') ||
    lower.includes('co mam jeszcze do zrobienia') ||
    lower.includes('co mam do zrobienia') ||
    lower.includes('pokaż zadania') ||
    lower.includes('lista zadań')
  ) {
    const pending = tasks.filter((t) => t.status === 'pending');
    if (pending.length === 0) {
      return {
        intent: 'LIST_TASKS',
        reply: 'Nie masz obecnie żadnych otwartych zadań. Wszystko zrobione!',
      };
    }
    const list = pending.map((t, idx) => `${idx + 1}. ${t.title}${t.dueDate ? ` (termin: ${t.dueDate})` : ''}`).join('\n');
    return {
      intent: 'LIST_TASKS',
      reply: `Twoje aktywne zadania (${pending.length}):\n\n${list}`,
    };
  }

  // Pattern 3: Adding a Task ("Dodaj do zadań:", "Dodaj zadanie:", "Zadanie:", "Muszę...")
  const taskMatch = text.match(/(?:dodaj\s+(?:do\s+zadań|zadanie)(?:\s*:|\s+że)?|zadanie:)\s*(.*)/i);
  if (taskMatch && taskMatch[1]) {
    let taskTitle = taskMatch[1].trim();
    // remove leading punctuation or quotes
    taskTitle = taskTitle.replace(/^["']|["']$/g, '');

    const newTask: TaskItem = {
      id: 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      title: taskTitle.charAt(0).toUpperCase() + taskTitle.slice(1),
      status: 'pending',
      createdAt: new Date().toISOString(),
      dueDate: formatDueLabel(resolveDueDateFromText(text), resolveTimeFromText(text)) || undefined,
      dueTime: resolveTimeFromText(text) || undefined,
    };

    return {
      intent: 'ADD_TASK',
      reply: `Dodałem zadanie: "${newTask.title}".`,
      newTask,
      actionMeta: {
        type: 'task_added',
        title: 'Dodano zadanie',
        data: newTask,
      },
    };
  }

  // Pattern 4a: Reschedule or append to an existing reminder
  if (isReminderUpdateCommand(text)) {
    const found = matchReminder(reminders, reminderUpdateQuery(text));
    if (!found) {
      return {
        intent: 'UPDATE_REMINDER',
        reply: 'Nie znalazłem takiego przypomnienia. Powiedz które przesunąć albo do którego dopisać.',
      };
    }
    const next = applyReminderPatch(found, {
      append: extractAppendText(text),
      originalInput: text,
    });
    return {
      intent: 'UPDATE_REMINDER',
      reply: next.reply,
      updatedReminders: [next.update],
      actionMeta: {
        type: 'reminder_updated',
        title: 'Zaktualizowano przypomnienie',
        data: next.reminder,
      },
    };
  }

  // Pattern 4: Reminder / alarm ("Przypomnij mi...", "Ustaw alarm na 14:00", "Zbudź mnie za 10 minut")
  if (/(?:przypomnij(?:\s+mi)?|ustaw\s+alarm|włącz\s+alarm|alarm\s+na|zbudź\s+mnie|obudź\s+mnie)/i.test(text)) {
    const remTitle = extractReminderTitle(text);
    const relativeMs = parseRelativeOffsetMs(text);
    if (relativeMs !== null) {
      const due = new Date(Date.now() + relativeMs);
      return buildReminderResult(remTitle, formatDateYMD(due), padTime(`${due.getHours()}:${due.getMinutes()}`));
    }

    const rawDate = parseReminderDateFromText(text);
    const rawTime = resolveTimeFromText(text) || '10:00';
    return buildReminderResult(remTitle, rawDate, rawTime);
  }

  // Pattern 5: Adding Memory ("Zapamiętaj, że...", "Zapamiętaj:...", "Zapisz, że...", "W czwartek mam...", "Jutro jadę...")
  const memoryMatch = text.match(/(?:zapamiętaj|zapisz)(?:,\s*że|:\s*|\s+że|\s+to)?\s*(.*)/i);
  if (memoryMatch && memoryMatch[1]) {
    let memoryContent = memoryMatch[1].trim();
    memoryContent = memoryContent.replace(/^["']|["']$/g, '');
    memoryContent = normalizeMemoryFact(memoryContent);

    const newMemory: MemoryItem = {
      id: 'mem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      content: memoryContent.charAt(0).toUpperCase() + memoryContent.slice(1),
      category: categorizeMemory(memoryContent),
      createdAt: new Date().toISOString(),
      source: 'voice',
    };

    return {
      intent: 'ADD_MEMORY',
      reply: `Zapamiętałem: "${newMemory.content}". Możesz mnie o to zapytać w każdej chwili.`,
      newMemory,
      actionMeta: {
        type: 'memory_added',
        title: 'Zapisano w pamięci',
        data: newMemory,
      },
    };
  }

  // Handle explicit statement like "Jutro jadę do Krakowa" -> Save as contextual memory
  if (lower.startsWith('jutro jadę') || lower.startsWith('w czwartek mam') || lower.startsWith('mój pin to') || lower.startsWith('kod do')) {
    const newMemory: MemoryItem = {
      id: 'mem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      content: text.charAt(0).toUpperCase() + text.slice(1),
      category: categorizeMemory(text),
      createdAt: new Date().toISOString(),
      source: 'voice',
    };

    return {
      intent: 'ADD_MEMORY',
      reply: `Zapisałem w pamięci: "${newMemory.content}".`,
      newMemory,
      actionMeta: {
        type: 'memory_added',
        title: 'Zapisano w pamięci',
        data: newMemory,
      },
    };
  }

  // Pattern 6: Querying recent memories ("Co ostatnio kazałem Ci zapamiętać?", "Co zapamiętałeś?", "Co pamiętasz?")
  if (
    lower.includes('co ostatnio kazałem') ||
    lower.includes('co ostatnio zapamiętałeś') ||
    lower.includes('co pamiętasz') ||
    lower.includes('pokaż pamięć')
  ) {
    if (memories.length === 0) {
      return {
        intent: 'QUERY_MEMORY',
        reply: 'Moja pamięć jest jeszcze pusta. Powiedz mi np. "Zapamiętaj, że Piotr Kowalski jest moim mechanikiem".',
      };
    }
    const recent = [...memories].reverse().slice(0, 3);
    const list = recent.map((m, idx) => `${idx + 1}. ${m.content}`).join('\n');
    return {
      intent: 'QUERY_MEMORY',
      reply: `Oto ostatnio zapamiętane informacje:\n\n${list}`,
    };
  }

  // Pattern 7: Specific Memory Queries ("Kto jest moim mechanikiem?", "Gdzie jutro jadę?", "Jaki mam PIN?", "Kto jest...")
  const foundMemory = searchMemory(text, memories, history);
  if (foundMemory) {
    return {
      intent: 'QUERY_MEMORY',
      reply: foundMemory,
    };
  }

  // Pattern 8: Greetings & general assistance
  if (lower === 'cześć' || lower === 'hej' || lower === 'dzień dobry' || lower === 'witaj') {
    return {
      intent: 'GENERAL_CHAT',
      reply: 'Cześć! W czym mogę Ci dzisiaj pomóc? Możesz mi coś podyktować do zapamiętania, dodać zadanie lub zapytać o plan dnia.',
    };
  }

  if (lower.includes('kim jesteś') || lower.includes('co potrafisz')) {
    return {
      intent: 'GENERAL_CHAT',
      reply: 'Jestem Twoim osobistym asystentem i zewnętrzną pamięcią. Zapamiętuję ważne fakty, kontakty, kody, zarządzam Twoimi zadaniami i przypomnieniami oraz przejmuję telefony, gdy jesteś zajęty.',
    };
  }

  if (lower.includes('dzięki') || lower.includes('dziękuję')) {
    return {
      intent: 'GENERAL_CHAT',
      reply: 'Nie ma za co! Zawsze do usług.',
    };
  }

  // If no exact match found, answer gracefully
  return {
    intent: 'GENERAL_CHAT',
    reply: `Przyjąłem: "${text}". Jeśli chcesz, żebym to zapamiętał powiedz "Zapamiętaj, że...", albo "Dodaj zadanie:", "Przypomnij mi..."`,
  };
}

function categorizeMemory(content: string): 'person' | 'location' | 'code_pin' | 'date' | 'general' {
  const l = content.toLowerCase();
  if (l.includes('mechanik') || l.includes('lekarz') || l.includes('księgow') || l.includes('koleg') || l.includes('jest moim')) return 'person';
  if (l.includes('jadę do') || l.includes('jest w') || l.includes('adres') || l.includes('ulic')) return 'location';
  if (l.includes('pin') || l.includes('kod') || l.includes('hasło') || l.includes('domofon')) return 'code_pin';
  if (l.includes('spotkanie') || l.includes('termin') || l.includes('czwartek') || l.includes('piątek') || l.includes('godzin')) return 'date';
  return 'general';
}

/** Strip meta phrases like "W pamięci:" / "W pamieci:" from stored facts. */
function normalizeMemoryFact(content: string): string {
  let fact = content
    .replace(/^["'«»]+|["'«»]+$/g, '')
    .replace(
      /^(znalazł[ae]m\s+|zapisał[ae]m\s+|zapamiętał[ae]m\s+)?w\s+pami[eę]ci[:\s.\-]*/gi,
      ''
    )
    .replace(/\s+w\s+pami[eę]ci\.?$/gi, '')
    .replace(/^["'«»]+|["'«»]+$/g, '')
    .trim();

  if (fact) {
    fact = fact.charAt(0).toUpperCase() + fact.slice(1);
  }
  return fact;
}

/** Keep a single "Znalazłem w pamięci" lead-in; drop a second "W pamięci:". */
function sanitizeMemoryReply(reply: string): string {
  let text = reply.trim();
  const lead = 'Znalazłem w pamięci.';
  const leadRe = /^znalazł[ae]m\s+w\s+pami[eę]ci[.!]?\s*/i;

  if (leadRe.test(text)) {
    const rest = normalizeMemoryFact(text.replace(leadRe, ''));
    text = rest ? `${lead} ${rest}` : lead;
  } else {
    text = text.replace(/^(w\s+pami[eę]ci[:\s.\-]*)+/i, '').trim();
  }

  // Collapse accidental double lead-ins
  text = text.replace(
    /(znalazł[ae]m\s+w\s+pami[eę]ci[.!]?\s*){2,}/gi,
    `${lead} `
  );

  return text;
}

function searchMemory(query: string, memories: MemoryItem[], history: ChatMessage[]): string | null {
  const q = query.toLowerCase().replace(/[?!.,]/g, '').trim();

  // Question: "Kto jest moim mechanikiem?" or "kto to mechanik"
  if (q.includes('mechanik')) {
    const mem = memories.find((m) => m.content.toLowerCase().includes('mechanik'));
    if (mem) {
      // Extract name if "Piotr Kowalski jest moim mechanikiem"
      const nameMatch = mem.content.match(/^([A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż\s]+)\s+jest\s+moim\s+mechanikiem/i);
      if (nameMatch) {
        return `${nameMatch[1].trim()}.`;
      }
      return `${mem.content}.`;
    }
  }

  // Question: "Gdzie jutro jadę?" or "Dokąd jadę?"
  if (q.includes('gdzie') && (q.includes('jadę') || q.includes('jad')) || q.includes('dokąd')) {
    const mem = memories.find((m) => m.content.toLowerCase().includes('jadę do') || m.content.toLowerCase().includes('jadę'));
    if (mem) {
      const destMatch = mem.content.match(/jadę\s+(?:do\s+)?([A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż\s]+)/i);
      if (destMatch) {
        return `Do ${destMatch[1].trim().replace(/^do\s+/i, '')}.`;
      }
      return `${mem.content}.`;
    }

    // Check conversation history
    for (let i = history.length - 1; i >= 0; i--) {
      const h = history[i].text.toLowerCase();
      if (h.includes('jadę do')) {
        const match = history[i].text.match(/jadę\s+(?:do\s+)?([A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż\s]+)/i);
        if (match) return `Do ${match[1].trim().replace(/^do\s+/i, '')}.`;
      }
    }
  }

  // Question: "Kiedy mam spotkanie z Piotrem?" or "O której spotkanie?"
  if (q.includes('spotkanie') && (q.includes('piotr') || q.includes('piotrem'))) {
    const mem = memories.find((m) => m.content.toLowerCase().includes('spotkanie') && m.content.toLowerCase().includes('piotr'));
    if (mem) return `${mem.content}.`;
  }

  // Question: "Jaki jest kod do domofonu?" / "PIN"
  if (q.includes('kod') || q.includes('pin') || q.includes('domofon') || q.includes('hasło')) {
    const mem = memories.find(
      (m) =>
        m.content.toLowerCase().includes('kod') ||
        m.content.toLowerCase().includes('pin') ||
        m.content.toLowerCase().includes('domofon')
    );
    if (mem) return `${mem.content}.`;
  }

  // General keyword scan across all memories
  const stopWords = new Set([
    'jest', 'moim', 'moja', 'moje', 'kto', 'gdzie', 'kiedy', 'jaki', 'jaka', 'jakie',
    'czym', 'jakiś', 'numer', 'do', 'mam', 'mój', 'mojej', 'podaj', 'powiedz', 'ile',
  ]);
  const words = q.split(/\s+/).filter((w) => w.length > 2 && !stopWords.has(w));
  for (const memory of memories) {
    const memLower = memory.content.toLowerCase();
    const matchesAll = words.some((word) => memLower.includes(word));
    if (matchesAll) {
      const fact = normalizeMemoryFact(memory.content);
      return fact ? `Znalazłem w pamięci. ${fact}` : 'Znalazłem w pamięci.';
    }
  }

  return null;
}
