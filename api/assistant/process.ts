import type { VercelRequest, VercelResponse } from '../types';
import { GoogleGenAI } from '@google/genai';

export const config = {
  maxDuration: 60,
};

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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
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

    const ai = getGeminiClient();
    if (!ai) {
      res.status(200).json({ useFallback: true });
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
1. "ADD_MEMORY" - użytkownik prosi o zapamiętanie faktu, informacji, relacji, kodu
2. "QUERY_MEMORY" - użytkownik pyta o zapamiętaną informację
3. "ADD_TASK" - użytkownik dodaje zadanie
4. "LIST_TASKS" - użytkownik pyta o zadania
5. "COMPLETE_TASK" - użytkownik informuje o wykonaniu zadania
6. "ADD_REMINDER" - użytkownik prosi o przypomnienie LUB alarm ("Przypomnij mi...", "Ustaw alarm na 14:00", "Zbudź mnie za 10 minut")
7. "DAY_SUMMARY" - użytkownik pyta o plan dnia
8. "GENERAL_CHAT" - powitanie, proste pytanie, podziękowanie

Zasady odpowiedzi (szczególnie QUERY_MEMORY):
- Bądź zwięzły. Podaj fakt wprost.
- Jeśli odnosisz się do zapisanej informacji, użyj frazy „Znalazłem w pamięci” maksymalnie raz, potem sam fakt.
- Nie powtarzaj „w pamięci” drugi raz.
- W extractedMemory.content zapisuj TYLKO sam fakt, bez fraz „w pamięci”.
- Przy ADD_REMINDER: date MUSI być YYYY-MM-DD, time MUSI być HH:mm. Przelicz "dzisiaj", "jutro" i "za 10 minut" na konkretną datę i godzinę względem currentTime.
- Przy listach zadań i planu dnia nie używaj haczyków (✓), checkboxów ani emoji statusu.

Zwróć odpowiedź w czystym formacie JSON o schemacie:
{
  "intent": "ADD_MEMORY" | "QUERY_MEMORY" | "ADD_TASK" | "LIST_TASKS" | "COMPLETE_TASK" | "ADD_REMINDER" | "DAY_SUMMARY" | "GENERAL_CHAT",
  "reply": "Treść odpowiedzi asystenta do użytkownika w naturalnym języku polskim",
  "extractedMemory": { "content": "...", "category": "person" | "location" | "code_pin" | "date" | "general" },
  "extractedTask": { "title": "...", "description": "...", "dueDate": "..." },
  "extractedReminder": { "title": "...", "date": "YYYY-MM-DD", "time": "HH:mm" },
  "completedTaskId": "..."
}`;

    const contents = [
      ...conversationHistory.slice(-6).map((msg: { sender: string; text: string }) => ({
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
      contents,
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

    res.status(200).json(parsedResult);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error processing message with Gemini:', message);
    res.status(200).json({ useFallback: true, error: message });
  }
}
