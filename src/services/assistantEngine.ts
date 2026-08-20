import { MemoryItem, TaskItem, ReminderItem, ChatMessage, ActionMetadata } from '../types';

export interface ProcessResult {
  reply: string;
  intent: string;
  newMemory?: MemoryItem;
  newTask?: TaskItem;
  newReminder?: ReminderItem;
  completedTaskId?: string;
  actionMeta?: ActionMetadata;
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
    const response = await fetch('/api/assistant/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userMessage: trimmed,
        memories,
        tasks,
        reminders,
        conversationHistory: history.slice(-6).map((m) => ({ sender: m.sender, text: m.text })),
        currentTime: new Date().toISOString(),
      }),
    });

    if (response.ok) {
      const data = await response.json();
      if (!data.useFallback && data.reply) {
        return handleGeminiResponse(data, userText);
      }
    }
  } catch (err) {
    console.debug('Backend API request failed, using intelligent local engine:', err);
  }

  // 2. Local Intelligent Fallback Engine (fully offline and instantaneous)
  return processLocalAssistantMessage(trimmed, memories, tasks, reminders, history);
}

function handleGeminiResponse(data: any, originalInput: string): ProcessResult {
  const result: ProcessResult = {
    reply: sanitizeMemoryReply(String(data.reply || '')),
    intent: data.intent || 'GENERAL_CHAT',
  };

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
    const task: TaskItem = {
      id: 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      title: data.extractedTask.title,
      description: data.extractedTask.description,
      status: 'pending',
      createdAt: new Date().toISOString(),
      dueDate: data.extractedTask.dueDate,
    };
    result.newTask = task;
    result.actionMeta = {
      type: 'task_added',
      title: 'Dodano nowe zadanie',
      data: task,
    };
  }

  if (data.extractedReminder?.title) {
    const reminder: ReminderItem = {
      id: 'rem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      title: data.extractedReminder.title,
      date: data.extractedReminder.date || 'dzisiaj',
      time: data.extractedReminder.time || '10:00',
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    result.newReminder = reminder;
    result.actionMeta = {
      type: 'reminder_added',
      title: 'Ustawiono przypomnienie',
      data: reminder,
    };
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
    activeTasks.forEach((t) => itemsList.push(`✓ Zadanie: ${t.title}${t.dueDate ? ` (termin: ${t.dueDate})` : ''}`));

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

  // Pattern 4: Adding a Reminder ("Przypomnij mi jutro o 10...", "Przypomnij mi dzisiaj o 15...")
  const reminderMatch = text.match(/przypomnij\s+mi\s+(?:(dzisiaj|jutro|w\s+\w+|\d{1,2}\s+\w+))?\s*(?:o\s+(\d{1,2}(?::\d{2})?))?,?\s*(?:żebym|żeby|o|że)?\s*(.*)/i);
  if (reminderMatch) {
    const rawDate = reminderMatch[1] ? reminderMatch[1].trim() : 'dzisiaj';
    const rawTime = reminderMatch[2] ? (reminderMatch[2].includes(':') ? reminderMatch[2] : `${reminderMatch[2]}:00`) : '10:00';
    let remTitle = reminderMatch[3] ? reminderMatch[3].trim() : '';

    if (!remTitle) {
      remTitle = text.replace(/przypomnij\s+mi/i, '').trim();
    }
    // Clean up title
    remTitle = remTitle.replace(/^(żebym|żeby|o|że)\s+/i, '').trim();
    remTitle = remTitle.charAt(0).toUpperCase() + remTitle.slice(1);

    const newReminder: ReminderItem = {
      id: 'rem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      title: remTitle || 'Ważne przypomnienie',
      date: rawDate,
      time: rawTime,
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    return {
      intent: 'ADD_REMINDER',
      reply: `Ustawiono przypomnienie na ${rawDate} o ${rawTime}: "${newReminder.title}".`,
      newReminder,
      actionMeta: {
        type: 'reminder_added',
        title: 'Ustawiono przypomnienie',
        data: newReminder,
      },
    };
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
