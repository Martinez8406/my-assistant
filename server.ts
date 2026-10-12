import express from 'express';
import path from 'path';
import https from 'https';
import dotenv from 'dotenv';
import { processAssistantWithGpt } from './src/server/assistantProcess';
import { publicSupabaseConfig, requireUser } from './api/_lib/auth';
import {
  deleteMemory,
  deleteReminder,
  deleteTask,
  insertCallLog,
  insertMemory,
  insertMessage,
  insertTask,
  loadAppState,
  patchReminder,
  patchTask,
  PersistError,
  upsertReminder,
  upsertSetting,
} from './api/_lib/persist';
import { getPhoneAlertInfo, notifyReminderOnPhone, sendPhonePush } from './api/_lib/phonePush';
import {
  noteClientLeaving,
  noteClientPresence,
  removeCachedReminder,
  startReminderDispatcher,
  upsertCachedReminder,
} from './src/server/reminderAlerts';
import { transcribeAudio, categorizeTranscript } from './src/server/voiceProcess';
import {
  DEFAULT_MODEL_ID,
  loadAssistantVoices,
  sanitizeVoiceId,
} from './src/server/elevenLabs';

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

function authUserId(req: express.Request): string {
  return (req as { authUser?: { id: string } }).authUser?.id || '';
}

function persistFail(res: express.Response, error: unknown) {
  if (error instanceof PersistError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : 'Unknown error';
  res.status(500).json({ error: message });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.get('/api/auth/config', (_req, res) => {
  const { url, anonKey } = publicSupabaseConfig();
  res.json({ url, anonKey: anonKey ? anonKey : '' });
});

app.get('/api/config', (_req, res) => {
  const { url, anonKey } = publicSupabaseConfig();
  res.json({ url, anonKey: anonKey ? anonKey : '' });
});

app.use('/api', async (req, res, next) => {
  if (req.path === '/health' || req.path === '/auth/config' || req.path === '/config') {
    next();
    return;
  }
  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: 'Wymagane logowanie' });
    return;
  }
  (req as { authUser?: { id: string; email: string } }).authUser = user;
  next();
});

// ----------------------------------------------------
// DATABASE SYNC & PERSISTENCE ENDPOINTS (PostgreSQL / Cloud SQL)
// ----------------------------------------------------

app.get('/api/state', async (req, res) => {
  try {
    res.json(await loadAppState(authUserId(req)));
  } catch (error) {
    persistFail(res, error);
  }
});

app.post('/api/memories', async (req, res) => {
  try {
    const id = await insertMemory(authUserId(req), req.body || {});
    res.json({ success: true, id });
  } catch (error) {
    persistFail(res, error);
  }
});

app.delete('/api/memories/:id', async (req, res) => {
  try {
    await deleteMemory(authUserId(req), req.params.id);
    res.json({ success: true });
  } catch (error) {
    persistFail(res, error);
  }
});

app.post('/api/tasks', async (req, res) => {
  try {
    const id = await insertTask(authUserId(req), req.body || {});
    res.json({ success: true, id });
  } catch (error) {
    persistFail(res, error);
  }
});

app.patch('/api/tasks/:id', async (req, res) => {
  try {
    await patchTask(authUserId(req), req.params.id, req.body?.status || 'pending');
    res.json({ success: true });
  } catch (error) {
    persistFail(res, error);
  }
});

app.delete('/api/tasks/:id', async (req, res) => {
  try {
    await deleteTask(authUserId(req), req.params.id);
    res.json({ success: true });
  } catch (error) {
    persistFail(res, error);
  }
});

app.post('/api/reminders', async (req, res) => {
  try {
    const saved = await upsertReminder(authUserId(req), req.body || {});
    upsertCachedReminder(saved.reminder);
    res.json({ success: true, id: saved.id });
  } catch (error) {
    persistFail(res, error);
  }
});

app.patch('/api/reminders/:id', async (req, res) => {
  try {
    const current = await patchReminder(authUserId(req), req.params.id, req.body || {});
    if (current) upsertCachedReminder(current);
    res.json({ success: true });
  } catch (error) {
    persistFail(res, error);
  }
});

app.delete('/api/reminders/:id', async (req, res) => {
  try {
    await deleteReminder(authUserId(req), req.params.id);
    removeCachedReminder(req.params.id);
    res.json({ success: true });
  } catch (error) {
    persistFail(res, error);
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

app.get('/api/phone-alerts', async (req, res) => {
  res.json(await getPhoneAlertInfo(authUserId(req)));
});

app.post('/api/phone-alerts/test', async (req, res) => {
  const info = await getPhoneAlertInfo(authUserId(req));
  const ok = await sendPhonePush(info.topic, 'Przypomnienie', 'Test alarmu na zablokowanym telefonie');
  res.json({ success: ok, ...info });
});

app.post('/api/phone-alerts/notify', async (req, res) => {
  const reminder = req.body || {};
  if (!reminder.id || !reminder.title) {
    res.status(400).json({ error: 'Brak przypomnienia' });
    return;
  }
  const ok = await notifyReminderOnPhone(authUserId(req), {
    id: reminder.id,
    title: reminder.title,
    date: reminder.date || '',
    time: reminder.time || '',
    status: reminder.status || 'active',
    createdAt: reminder.createdAt || new Date().toISOString(),
  });
  res.json({ success: ok });
});

app.post('/api/messages', async (req, res) => {
  try {
    const id = await insertMessage(authUserId(req), req.body || {});
    res.json({ success: true, id });
  } catch (error) {
    persistFail(res, error);
  }
});

app.post('/api/call-logs', async (req, res) => {
  try {
    const id = await insertCallLog(authUserId(req), req.body || {});
    res.json({ success: true, id });
  } catch (error) {
    persistFail(res, error);
  }
});

app.post('/api/settings', async (req, res) => {
  try {
    const key = typeof req.body?.key === 'string' ? req.body.key : '';
    if (!key) {
      res.status(400).json({ error: 'Brak klucza ustawienia' });
      return;
    }
    await upsertSetting(authUserId(req), key, req.body?.value);
    res.json({ success: true });
  } catch (error) {
    persistFail(res, error);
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

    const parsedResult = await processAssistantWithGpt({
      userMessage,
      memories,
      tasks,
      reminders,
      conversationHistory,
      currentTime,
    });
    res.json(parsedResult);
  } catch (error: any) {
    console.error('Error processing message with GPT:', error);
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
app.get('/api/tts', async (_req, res) => {
  try {
    res.json(await loadAssistantVoices());
  } catch (error) {
    console.error('ElevenLabs voices list failed');
    res.status(500).json({ error: 'Nie udało się pobrać głosów' });
  }
});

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

    const voiceId = sanitizeVoiceId(req.body?.voiceId, sanitizeVoiceId(process.env.ELEVENLABS_VOICE_ID));
    const modelId = process.env.ELEVENLABS_MODEL_ID || DEFAULT_MODEL_ID;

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
