import { GoogleGenAI } from '@google/genai';
import { MemoryItem, TaskItem, ReminderItem, ChatMessage } from '../types';
import {
  buildVoiceFunctions,
  buildVoiceReply,
  buildVoiceSystemInstruction,
  mapFunctionCallsToNotes,
  VoiceFunctionCall,
  VoiceMappedNote,
} from './voiceTools';

const GEMINI_VOICE_MODEL = process.env.GEMINI_VOICE_MODEL || 'gemini-3.7-flash';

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

const TRANSCRIBE_PROMPT = `Przepisz dokładnie wypowiedź z nagrania.
Zwróć TYLKO czysty tekst transkrypcji, bez komentarzy, bez cudzysłowów, bez znaczników markdown.
Język: polski.
Jeśli nagranie jest puste, niesłyszalne albo nie zawiera mowy, zwróć pusty string.`;

function extractFunctionCalls(response: {
  functionCalls?: Array<{ name?: string; args?: Record<string, unknown> }>;
  candidates?: Array<{
    content?: { parts?: Array<{ functionCall?: { name?: string; args?: Record<string, unknown> } }> };
  }>;
}): VoiceFunctionCall[] {
  const fromHelper = Array.isArray(response.functionCalls) ? response.functionCalls : [];
  const raw =
    fromHelper.length > 0
      ? fromHelper
      : (response.candidates?.[0]?.content?.parts || [])
          .map((part) => part.functionCall)
          .filter(Boolean);

  return raw
    .filter((call): call is { name: string; args?: Record<string, unknown> } => !!call?.name)
    .map((call) => ({
      name: call.name,
      args: call.args && typeof call.args === 'object' ? call.args : {},
    }));
}

export async function transcribeAudio(input: {
  audioBase64: string;
  mimeType?: string;
}): Promise<{ transcript: string } | { error: string; useFallback?: boolean }> {
  const ai = getGeminiClient();
  if (!ai) {
    return { error: 'Brak GEMINI_API_KEY', useFallback: true };
  }

  const mimeType = input.mimeType && input.mimeType.startsWith('audio/')
    ? input.mimeType
    : 'audio/webm';

  const response = await ai.models.generateContent({
    model: GEMINI_VOICE_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: input.audioBase64 } },
          { text: TRANSCRIBE_PROMPT },
        ],
      },
    ],
    config: {
      temperature: 0,
    },
  });

  const transcript = String(response.text || '')
    .replace(/^["'«»]+|["'«»]+$/g, '')
    .trim();

  return { transcript };
}

export async function categorizeTranscript(input: {
  transcript: string;
  memories?: MemoryItem[];
  tasks?: TaskItem[];
  reminders?: ReminderItem[];
  conversationHistory?: Array<Pick<ChatMessage, 'sender' | 'text'>>;
  currentTime?: string;
}): Promise<
  | { notes: VoiceMappedNote[]; reply: string; functionCalls: VoiceFunctionCall[] }
  | { error: string; useFallback: true }
> {
  const ai = getGeminiClient();
  if (!ai) {
    return { error: 'Brak GEMINI_API_KEY', useFallback: true };
  }

  const transcript = String(input.transcript || '').trim();
  if (!transcript) {
    return { notes: [], reply: '', functionCalls: [] };
  }

  const now = input.currentTime ? new Date(input.currentTime) : new Date();
  const currentTime = Number.isNaN(now.getTime()) ? new Date().toISOString() : now.toISOString();

  const response = await ai.models.generateContent({
    model: GEMINI_VOICE_MODEL,
    contents: [
      ...(input.conversationHistory || []).slice(-6).map((msg) => ({
        role: msg.sender === 'user' ? 'user' : 'model',
        parts: [{ text: msg.text }],
      })),
      {
        role: 'user',
        parts: [{ text: transcript }],
      },
    ],
    config: {
      systemInstruction: buildVoiceSystemInstruction({
        currentTime,
        memories: input.memories || [],
        tasks: input.tasks || [],
        reminders: input.reminders || [],
      }),
      tools: [{ functionDeclarations: buildVoiceFunctions() }],
      temperature: 0.2,
    },
  });

  const functionCalls = extractFunctionCalls(response);
  if (functionCalls.length === 0) {
    const text = String(response.text || '').trim();
    if (text) {
      return {
        functionCalls: [],
        notes: [{ type: 'REPLY', content: text }],
        reply: text,
      };
    }
    return { error: 'Brak function call', useFallback: true };
  }

  const notes = mapFunctionCallsToNotes(functionCalls, transcript, new Date(currentTime));
  return {
    functionCalls,
    notes,
    reply: buildVoiceReply(notes),
  };
}
