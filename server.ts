import express from 'express';
import path from 'path';
import https from 'https';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { getDb, schema } from './src/db';
import { eq, desc } from 'drizzle-orm';
import {
  getCachedReminder,
  getPhoneAlertInfo,
  noteClientLeaving,
  noteClientPresence,
  removeCachedReminder,
  notifyReminderOnPhone,
  sendPhonePush,
  startReminderDispatcher,
  upsertCachedReminder,
} from './src/server/reminderAlerts';
import { ReminderItem } from './src/types';
import { transcribeAudio, categorizeTranscript } from './src/server/voiceProcess';

dotenv.config();

const app = express();
const PORT = 3005;

app.use(express.json({ limit: '12mb' }));

async function fetchElevenLabsAudio(
  voiceId: string,
  apiKey: string,
  body: Record<string, unknown>
): Promise<{ statusCode: number; buffer: Buffer }> {
  // On Vercel / normal Node TLS works with fetch. Local Windows sometimes needs the
  // legacy https agent with rejectUnauthorized: false.
  if (process.env.VERCEL || process.env.ELEVENLABS_USE_FETCH === '1') {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify(body),
      }
    );
    const buffer = Buffer.from(await res.arrayBuffer());
    return { statusCode: res.status, buffer };
  }

  const payload = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.elevenlabs.io',
        path: `/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
          'Content-Length': Buffer.byteLength(payload),
        },
        rejectUnauthorized: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 500,
            buffer: Buffer.concat(chunks),
          });
        });
      }
    );

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// Initialize Gemini with telemetry User-Agent header
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  if (!aiClient && process.env.GEMINI_API_KEY) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ----------------------------------------------------
// DATABASE SYNC & PERSISTENCE ENDPOINTS (PostgreSQL / Cloud SQL)
// ----------------------------------------------------

// Load full state from PostgreSQL
app.get('/api/state', async (_req, res) => {
  try {
    if (!process.env.DATABASE_URL) {
      res.json({ hasDatabase: false });
      return;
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

    const formattedMessages = allMessages.map((m) => ({
      id: m.id,
      sender: m.sender,
      text: m.text,
      timestamp: m.timestamp.toISOString(),
      actionMeta: m.actionMeta ? JSON.parse(m.actionMeta) : undefined,
    }));

    const formattedMemories = allMemories.map((m) => ({
      id: m.id,
      content: m.content,
      category: m.category || 'general',
      source: m.source || 'voice',
      createdAt: m.createdAt.toISOString(),
    }));

    const formattedTasks = allTasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description || undefined,
      status: t.status as 'pending' | 'completed',
      dueDate: t.dueDate || undefined,
      createdAt: t.createdAt.toISOString(),
      completedAt: t.completedAt ? t.completedAt.toISOString() : undefined,
    }));

    const formattedReminders = allReminders.map((r) => ({
      id: r.id,
      title: r.title,
      date: r.date,
      time: r.time,
      status: r.status as 'active' | 'completed' | 'dismissed',
      createdAt: r.createdAt.toISOString(),
    }));

    const formattedCalls = allCallLogs.map((c) => ({
      id: c.id,
      caller: c.caller,
      phone: c.phone || '',
      subject: c.subject,
      summary: c.summary,
      actionTask: c.actionTask || undefined,
      transcript: c.transcript ? JSON.parse(c.transcript) : [],
      timestamp: c.timestamp.toISOString(),
    }));

    let busyState = { isBusy: false, untilTimestamp: null };
    let voiceEnabled = true;

    for (const setting of settings) {
      if (setting.key === 'busy_state') {
        try {
          busyState = JSON.parse(setting.value);
        } catch {}
      } else if (setting.key === 'voice_enabled') {
        try {
          voiceEnabled = JSON.parse(setting.value);
        } catch {}
      }
    }

    res.json({
      hasDatabase: true,
      memories: formattedMemories,
      tasks: formattedTasks,
      reminders: formattedReminders,
      callLogs: formattedCalls,
      messages: formattedMessages,
      busyState,
      voiceEnabled,
    });
  } catch (error: any) {
    console.error('Error fetching state from PostgreSQL:', error);
    res.status(500).json({ error: error.message });
  }
});

// Create Memory
app.post('/api/memories', async (req, res) => {
  try {
    const { id, content, category, source } = req.body;
    if (!content) {
      res.status(400).json({ error: 'Treść pamięci jest wymagana' });
      return;
    }
    const memId = id || 'mem_' + Date.now();
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db.insert(schema.memories).values({
        id: memId,
        content,
        category: category || 'general',
        source: source || 'voice',
        createdAt: new Date(),
      });
    }
    res.json({ success: true, id: memId });
  } catch (error: any) {
    console.error('Error creating memory:', error);
    res.status(500).json({ error: error.message });
  }
});

// Delete Memory
app.delete('/api/memories/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db.delete(schema.memories).where(eq(schema.memories.id, id));
    }
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting memory:', error);
    res.status(500).json({ error: error.message });
  }
});

// Create Task
app.post('/api/tasks', async (req, res) => {
  try {
    const { id, title, description, dueDate, status } = req.body;
    if (!title) {
      res.status(400).json({ error: 'Tytuł zadania jest wymagany' });
      return;
    }
    const taskId = id || 'task_' + Date.now();
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db.insert(schema.tasks).values({
        id: taskId,
        title,
        description,
        dueDate,
        status: status || 'pending',
        createdAt: new Date(),
      });
    }
    res.json({ success: true, id: taskId });
  } catch (error: any) {
    console.error('Error creating task:', error);
    res.status(500).json({ error: error.message });
  }
});

// Update Task Status
app.patch('/api/tasks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db
        .update(schema.tasks)
        .set({
          status,
          completedAt: status === 'completed' ? new Date() : null,
        })
        .where(eq(schema.tasks.id, id));
    }
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error updating task:', error);
    res.status(500).json({ error: error.message });
  }
});

// Delete Task
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db.delete(schema.tasks).where(eq(schema.tasks.id, id));
    }
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting task:', error);
    res.status(500).json({ error: error.message });
  }
});

// Create Reminder
app.post('/api/reminders', async (req, res) => {
  try {
    const { id, title, date, time, status, createdAt } = req.body;
    const remId = id || 'rem_' + Date.now();
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db
        .insert(schema.reminders)
        .values({
          id: remId,
          title,
          date,
          time,
          status: status || 'active',
          createdAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.reminders.id,
          set: {
            title,
            date,
            time,
            status: status || 'active',
          },
        });
    }
    upsertCachedReminder({
      id: remId,
      title,
      date,
      time,
      status: status || 'active',
      createdAt: createdAt || new Date().toISOString(),
    });
    res.json({ success: true, id: remId });
  } catch (error: any) {
    console.error('Error creating reminder:', error);
    res.status(500).json({ error: error.message });
  }
});

// Update Reminder
app.patch('/api/reminders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, date, time, title } = req.body;
    if (process.env.DATABASE_URL) {
      const db = getDb();
      const patch: Record<string, string> = {};
      if (typeof status === 'string') patch.status = status;
      if (typeof date === 'string') patch.date = date;
      if (typeof time === 'string') patch.time = time;
      if (typeof title === 'string') patch.title = title;
      if (Object.keys(patch).length > 0) {
        await db.update(schema.reminders).set(patch).where(eq(schema.reminders.id, id));
      }
    }
    const current = getCachedReminder(id);
    upsertCachedReminder({
      id,
      title: typeof title === 'string' ? title : current?.title || '',
      date: typeof date === 'string' ? date : current?.date || '',
      time: typeof time === 'string' ? time : current?.time || '',
      status: (typeof status === 'string' ? status : current?.status || 'active') as ReminderItem['status'],
      createdAt: current?.createdAt || new Date().toISOString(),
    });
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error updating reminder:', error);
    res.status(500).json({ error: error.message });
  }
});

// Delete Reminder
app.delete('/api/reminders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db.delete(schema.reminders).where(eq(schema.reminders.id, id));
    }
    removeCachedReminder(id);
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting reminder:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/presence', (req, res) => {
  if (req.body?.leaving) {
    noteClientLeaving();
  } else {
    const reminders = Array.isArray(req.body?.reminders) ? req.body.reminders : [];
    noteClientPresence(reminders);
  }
  res.json({ success: true });
});

app.get('/api/phone-alerts', (_req, res) => {
  res.json(getPhoneAlertInfo());
});

app.post('/api/phone-alerts/test', async (_req, res) => {
  const ok = await sendPhonePush('Przypomnienie', 'Test alarmu na zablokowanym telefonie');
  res.json({ success: ok, ...getPhoneAlertInfo() });
});

app.post('/api/phone-alerts/notify', async (req, res) => {
  const reminder = req.body || {};
  if (!reminder.id || !reminder.title) {
    res.status(400).json({ error: 'Brak przypomnienia' });
    return;
  }
  const ok = await notifyReminderOnPhone({
    id: reminder.id,
    title: reminder.title,
    date: reminder.date || '',
    time: reminder.time || '',
    status: reminder.status || 'active',
    createdAt: reminder.createdAt || new Date().toISOString(),
  });
  res.json({ success: ok });
});

// Save Chat Message
app.post('/api/messages', async (req, res) => {
  try {
    const { id, sender, text, actionMeta } = req.body;
    const msgId = id || 'msg_' + Date.now();
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db.insert(schema.chatMessages).values({
        id: msgId,
        sender,
        text,
        actionMeta: actionMeta ? JSON.stringify(actionMeta) : null,
        timestamp: new Date(),
      });
    }
    res.json({ success: true, id: msgId });
  } catch (error: any) {
    console.error('Error saving message:', error);
    res.status(500).json({ error: error.message });
  }
});

// Save Call Log
app.post('/api/call-logs', async (req, res) => {
  try {
    const { id, caller, phone, subject, summary, actionTask, transcript } = req.body;
    const callId = id || 'call_' + Date.now();
    if (process.env.DATABASE_URL) {
      const db = getDb();
      await db.insert(schema.callLogs).values({
        id: callId,
        caller,
        phone,
        subject,
        summary,
        actionTask,
        transcript: transcript ? JSON.stringify(transcript) : null,
        timestamp: new Date(),
      });
    }
    res.json({ success: true, id: callId });
  } catch (error: any) {
    console.error('Error saving call log:', error);
    res.status(500).json({ error: error.message });
  }
});

// Save Settings (Busy State, Voice Enabled)
app.post('/api/settings', async (req, res) => {
  try {
    const { key, value } = req.body;
    if (process.env.DATABASE_URL) {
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
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error saving settings:', error);
    res.status(500).json({ error: error.message });
  }
});

// ----------------------------------------------------
// AI ASSISTANT NATURAL LANGUAGE PROCESSING
// ----------------------------------------------------
app.post('/api/assistant/process', async (req, res) => {
  try {
    const { userMessage, memories = [], tasks = [], reminders = [], conversationHistory = [], currentTime } = req.body;

    if (!userMessage || typeof userMessage !== 'string') {
      res.status(400).json({ error: 'Brak wiadomości użytkownika' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.json({ useFallback: true });
      return;
    }

    const systemInstruction = `Jesteś "My Assistant" (Mój Asystent) — minimalistycznym, inteligentnym osobistym sekretarzem i zewnętrzną pamięcią użytkownika.
Twoim celem jest zdjęcie z głowy użytkownika konieczności pamiętania rzeczy i ręcznego robienia notatek.

JĘZYK (OBLIGATORYJNE):
- Zawsze odpowiadaj WYŁĄCZNIE po polsku.
- Pole "reply" musi być po polsku — nigdy po angielsku.
- Nawet jeśli użytkownik napisze lub podyktuje coś po angielsku, odpowiedz po polsku.
- Nie mieszaj języków. Nie używaj angielskich zwrotów typu "Got it", "Sure", "Here is", "I found".

Styl: zwięzły, kulturalny, konkretny, naturalny, nie gadatliwy.

Aktualny czas użytkownika: ${currentTime || new Date().toISOString()}.

Baza zapisanej pamięci użytkownika (fakty, relacje, kody, notatki):
${JSON.stringify(memories, null, 2)}

Aktualne zadania użytkownika:
${JSON.stringify(tasks, null, 2)}

Aktualne przypomnienia:
${JSON.stringify(reminders, null, 2)}

Twoje zadanie:
Przeanalizuj wypowiedź użytkownika i wybierz jedną z głównych intencji:
1. "ADD_MEMORY" - użytkownik prosi o zapamiętanie faktu, informacji, relacji, kodu ("Zapamiętaj, że...", "Piotr jest...", "Mój kod to...", "Jutro jadę do...")
2. "QUERY_MEMORY" - użytkownik pyta o zapamiętaną informację ("Kto jest...", "Gdzie jutro jadę?", "Jaki mam PIN...", "Co ostatnio kazałem Ci zapamiętać?")
3. "ADD_TASK" - użytkownik dodaje zadanie ("Dodaj zadanie...", "Muszę wysłać...", "Do zrobienia:...")
4. "LIST_TASKS" - użytkownik pyta o zadania ("Jakie mam zadania?", "Co mam do zrobienia?")
5. "COMPLETE_TASK" - użytkownik informuje o wykonaniu zadania ("Zrobiłem zadanie...", "Oznacz jako wykonane...")
6. "ADD_REMINDER" - użytkownik prosi o przypomnienie LUB alarm ("Przypomnij mi jutro o 10...", "Ustaw alarm na 14:00", "Zbudź mnie za 10 minut")
7. "DAY_SUMMARY" - użytkownik pyta o plan dnia ("Co mam dzisiaj?", "Co mam jutro?", "Jaki mam plan?")
8. "GENERAL_CHAT" - powitanie, proste pytanie, podziękowanie ("Cześć", "Dzięki", "Kim jesteś?")

Zasady odpowiedzi (szczególnie QUERY_MEMORY):
- Bądź zwięzły. Podaj fakt wprost.
- Jeśli odnosisz się do zapisanej informacji, użyj frazy „Znalazłem w pamięci” maksymalnie raz, potem sam fakt.
- Nie powtarzaj „w pamięci” drugi raz. Nie otaczaj całego faktu cudzysłowami.
- Przykład dobry: „Znalazłem w pamięci. Numer do księgowej to 601 234 567.”
- Przykład zły: „Znalazłem w pamięci. W pamięci: numer…” / „… mam w pamięci …”
- W extractedMemory.content zapisuj TYLKO sam fakt (np. „Numer księgowej to 570230684”), bez fraz „w pamięci” / „W pamieci:”.

- Przy listach zadań i planu dnia nie używaj haczyków (✓), checkboxów ani emoji statusu przy pozycjach.

Zwróć odpowiedź w czystym formacie JSON o schemacie:
{
  "intent": "ADD_MEMORY" | "QUERY_MEMORY" | "ADD_TASK" | "LIST_TASKS" | "COMPLETE_TASK" | "ADD_REMINDER" | "DAY_SUMMARY" | "GENERAL_CHAT",
  "reply": "Treść odpowiedzi asystenta do użytkownika w naturalnym języku polskim",
  "extractedMemory": {
    "content": "dokładna treść faktu do zapisania (jeśli ADD_MEMORY)",
    "category": "person" | "location" | "code_pin" | "date" | "general"
  } (opcjonalnie),
  "extractedTask": {
    "title": "Tytuł zadania (jeśli ADD_TASK)",
    "description": "Opcjonalny opis",
    "dueDate": "Opcjonalny termin (np. 'dzisiaj', 'jutro', '2026-08-17')"
  } (opcjonalnie),
  "extractedReminder": {
    "title": "Treść przypomnienia (jeśli ADD_REMINDER)",
    "date": "Data w formacie YYYY-MM-DD (przelicz 'dzisiaj'/'jutro' na konkretną datę względem currentTime)",
    "time": "Godzina w formacie HH:mm (np. '09:00', '10:30', '15:00')"
  } (opcjonalnie),
  "completedTaskId": "ID zadania do oznaczenia jako wykonane (jeśli COMPLETE_TASK)" (opcjonalnie)
}`;

    const contents = [
      ...conversationHistory.slice(-6).map((msg: any) => ({
        role: msg.sender === 'user' ? 'user' : 'model',
        parts: [{ text: msg.text }],
      })),
      {
        role: 'user',
        parts: [{ text: userMessage }],
      },
    ];

    const response = await ai.models.generateContent({
      model: 'gemini-3.7-flash',
      contents: contents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    });

    const rawText = response.text || '{}';
    let parsedResult;
    try {
      parsedResult = JSON.parse(rawText);
    } catch {
      parsedResult = {
        intent: 'GENERAL_CHAT',
        reply: rawText,
      };
    }

    res.json(parsedResult);
  } catch (error: any) {
    console.error('Error processing message with Gemini:', error);
    res.json({ useFallback: true, error: error.message });
  }
});

app.post('/api/assistant/transcribe', async (req, res) => {
  try {
    const audioBase64 = req.body?.audioBase64;
    const mimeType = req.body?.mimeType;
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Brak nagrania' });
      return;
    }
    const result = await transcribeAudio({ audioBase64, mimeType });
    res.json(result);
  } catch (error: any) {
    console.error('Voice transcribe failed:', error);
    res.json({ useFallback: true, error: error?.message || 'transcribe failed' });
  }
});

app.post('/api/assistant/categorize', async (req, res) => {
  try {
    const transcript = req.body?.transcript;
    if (!transcript || typeof transcript !== 'string') {
      res.status(400).json({ error: 'Brak transkrypcji' });
      return;
    }
    const result = await categorizeTranscript({
      transcript,
      memories: req.body?.memories || [],
      tasks: req.body?.tasks || [],
      reminders: req.body?.reminders || [],
      conversationHistory: req.body?.conversationHistory || [],
      currentTime: req.body?.currentTime,
    });
    res.json(result);
  } catch (error: any) {
    console.error('Voice categorize failed:', error);
    res.json({ useFallback: true, error: error?.message || 'categorize failed' });
  }
});

// Simulate incoming telephone call handler
app.post('/api/assistant/simulate-call', async (req, res) => {
  try {
    const { scenarioType = 'default' } = req.body;

    const defaultCall = {
      caller: 'Piotr Kowalski',
      phone: '+48 601 234 567',
      subject: 'Strona internetowa',
      summary: 'Piotr potrzebuje zmian na stronie internetowej do piątku i prosi o kontakt jutro rano.',
      actionTask: 'Oddzwonić do Piotra jutro rano w sprawie strony internetowej',
      transcript: [
        {
          speaker: 'caller',
          text: 'Dzień dobry, chciałem porozmawiać z Marcinem.',
        },
        {
          speaker: 'assistant',
          text: 'Dzień dobry. Marcin jest obecnie niedostępny. Mogę przekazać mu wiadomość. W czym mogę pomóc?',
        },
        {
          speaker: 'caller',
          text: 'Chodzi o stronę internetową. Proszę powiedzieć, że potrzebuję zmian do piątku i żeby oddzwonił jutro rano.',
        },
        {
          speaker: 'assistant',
          text: 'Oczywiście, zapisałem wiadomość: zmiany na stronie do piątku i prośba o kontakt jutro rano. Przekażę Marcinowi od razu po powrocie. Miłego dnia!',
        },
      ],
    };

    if (scenarioType === 'mechanic') {
      res.json({
        caller: 'Tomasz (Mechanik)',
        phone: '+48 502 987 654',
        subject: 'Odbiór samochodu z serwisu',
        summary: 'Samochód jest gotowy do odbioru. Wymieniono klocki hamulcowe i olej. Warsztat czynny do 18:00.',
        actionTask: 'Odebrać samochód od mechanika Tomasza przed 18:00',
        transcript: [
          { speaker: 'caller', text: 'Cześć Marcin, z tej strony Tomek z warsztatu samochodowego.' },
          { speaker: 'assistant', text: 'Dzień dobry! Marcin jest teraz zajęty, jestem jego asystentem. Słucham?' },
          { speaker: 'caller', text: 'Auto jest już zrobione, klocki i olej wymienione, można odbierać dzisiaj do godziny 18:00.' },
          { speaker: 'assistant', text: 'Świetnie, zapisałem informację o odbiorze auta do 18:00. Marcin otrzyma notatkę.' },
        ],
      });
      return;
    }

    if (scenarioType === 'doctor') {
      res.json({
        caller: 'Przychodnia Medyczna',
        phone: '+48 22 800 11 22',
        subject: 'Potwierdzenie wizyty',
        summary: 'Pani z rejestracji prosi o potwierdzenie wizyty u stomatologa w czwartek o 15:30.',
        actionTask: 'Potwierdzić wizytę u stomatologa na czwartek 15:30',
        transcript: [
          { speaker: 'caller', text: 'Dzień dobry, dzwonię z Centrum Medycznego w sprawie czwartkowej wizyty.' },
          { speaker: 'assistant', text: 'Dzień dobry, asystent Marcina przy telefonie. Marcin jest w tej chwili na spotkaniu.' },
          { speaker: 'caller', text: 'Chciałam tylko potwierdzić wizytę u stomatologa w czwartek na 15:30.' },
          { speaker: 'assistant', text: 'Dziękuję, zapisałem termin czwartek 15:30 i przekażę do kalendarza Marcina.' },
        ],
      });
      return;
    }

    res.json(defaultCall);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ----------------------------------------------------
// TEXT-TO-SPEECH (ElevenLabs) — server-side only
// ----------------------------------------------------
app.post('/api/tts', async (req, res) => {
  try {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: 'TTS niedostępne' });
      return;
    }

    const rawText = req.body?.text;
    if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
      res.status(400).json({ error: 'Brak tekstu do odczytania' });
      return;
    }

    const cleanText = rawText
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/#+/g, '')
      .replace(/`/g, '')
      .trim()
      .slice(0, 2500);

    const voiceId = process.env.ELEVENLABS_VOICE_ID || 'JBFqnCBsd6RMkjVDRZzb';
    const modelId = process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2';

    const elevenRes = await fetchElevenLabsAudio(voiceId, apiKey, {
      text: cleanText,
      model_id: modelId,
      language_code: 'pl',
    });

    if (elevenRes.statusCode < 200 || elevenRes.statusCode >= 300) {
      console.error('ElevenLabs TTS failed with status:', elevenRes.statusCode);
      res.status(502).json({ error: 'Nie udało się wygenerować głosu' });
      return;
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(elevenRes.buffer);
  } catch (error) {
    console.error('ElevenLabs TTS request failed');
    res.status(500).json({ error: 'Błąd generowania głosu' });
  }
});

// Vite Middleware & SPA serving (local / non-Vercel only)
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`My Assistant Server running on http://localhost:${PORT}`);
    startReminderDispatcher();
  });
}

export default app;

// On Vercel, /api/* is handled by serverless functions in /api.
// Locally we still start the full Node server.
if (!process.env.VERCEL) {
  startServer();
}
