import type { VercelRequest, VercelResponse } from '../types';

async function requireUser(req: VercelRequest) {
  const raw = req.headers?.authorization || req.headers?.Authorization || '';
  const header = Array.isArray(raw) ? raw[0] : String(raw || '');
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const url = (process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth)\/v1$/i, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || !token) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data.id ? data : null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!(await requireUser(req))) {
    res.status(401).json({ error: 'Wymagane logowanie' });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    res.status(200).json({ useFallback: true, error: 'Brak OPENAI_API_KEY' });
    return;
  }

  try {
    const {
      userMessage,
      memories = [],
      tasks = [],
      reminders = [],
      conversationHistory = [],
      currentTime,
    } = req.body || {};

    if (!userMessage || typeof userMessage !== 'string') {
      res.status(400).json({ error: 'Brak wiadomości użytkownika' });
      return;
    }

    const system = `Jesteś "My Assistant". Odpowiadaj WYŁĄCZNIE po polsku, zwięźle.
Aktualny czas: ${currentTime || new Date().toISOString()}
Pamięć: ${JSON.stringify(memories || [])}
Zadania: ${JSON.stringify(tasks || [])}
Przypomnienia: ${JSON.stringify(reminders || [])}

Intencje:
- ADD_REMINDER = nowe przypomnienie/alarm. extractedReminder.title, date (YYYY-MM-DD) i time (HH:mm) są OBOWIĄZKOWE — bez nich alarm się nie zapisze.
- UPDATE_REMINDER = przesuń istniejący alarm, zmień godzinę/datę albo dopisz treść. NIE twórz nowego.
  Używaj gdy użytkownik mówi: przesuń, przełóż, dopisz, zmień godzinę, dodaj do tego przypomnienia.
  extractedReminderUpdate: { query (fragment tytułu), reminderId z listy jeśli pasuje, date, time, append (tylko nowy dopisek) }
  Gdy jest tylko jedno aktywne przypomnienie, „przesuń alarm na 16:00” dotyczy jego.

Zwróć TYLKO JSON z polami intent, reply, extractedMemory, extractedTask, extractedReminder, extractedReminderUpdate, completedTaskId.`;

    const messages = [
      { role: 'system', content: system },
      ...((conversationHistory as Array<{ sender: string; text: string }>) || []).slice(-6).map((msg) => ({
        role: msg.sender === 'user' ? 'user' : 'assistant',
        content: msg.text,
      })),
      { role: 'user', content: userMessage },
    ];

    const openaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages,
      }),
    });
    const data = (await openaiRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!openaiRes.ok) {
      res.status(200).json({ useFallback: true, error: data.error?.message || `OpenAI ${openaiRes.status}` });
      return;
    }

    const raw = String(data.choices?.[0]?.message?.content || '{}')
      .replace(/^```json\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    try {
      res.status(200).json(JSON.parse(raw));
    } catch {
      res.status(200).json({ intent: 'GENERAL_CHAT', reply: raw });
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error processing message with GPT:', message);
    res.status(200).json({ useFallback: true, error: message });
  }
}
