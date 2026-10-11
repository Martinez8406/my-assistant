import { MemoryItem, TaskItem, ReminderItem, ChatMessage } from '../types';
import { hasOpenAiKey, openaiChatTools, openaiTranscribe } from './openaiRest';
import {
  buildOpenAiVoiceTools,
  buildVoiceReply,
  buildVoiceSystemInstruction,
  mapFunctionCallsToNotes,
  VoiceFunctionCall,
  VoiceMappedNote,
} from './voiceTools';

export async function transcribeAudio(input: {
  audioBase64: string;
  mimeType?: string;
}): Promise<{ transcript: string } | { error: string; useFallback?: boolean }> {
  if (!hasOpenAiKey()) {
    return { error: 'Brak OPENAI_API_KEY — dodaj klucz OpenAI w .env', useFallback: true };
  }

  const transcript = (await openaiTranscribe(input)).replace(/^["'«»]+|["'«»]+$/g, '').trim();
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
  if (!hasOpenAiKey()) {
    return { error: 'Brak OPENAI_API_KEY', useFallback: true };
  }

  const transcript = String(input.transcript || '').trim();
  if (!transcript) {
    return { notes: [], reply: '', functionCalls: [] };
  }

  const now = input.currentTime ? new Date(input.currentTime) : new Date();
  const currentTime = Number.isNaN(now.getTime()) ? new Date().toISOString() : now.toISOString();

  const { text, functionCalls } = await openaiChatTools({
    system: buildVoiceSystemInstruction({
      currentTime,
      memories: input.memories || [],
      tasks: input.tasks || [],
      reminders: input.reminders || [],
    }),
    messages: [
      ...(input.conversationHistory || []).slice(-6).map((msg) => ({
        role: (msg.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: msg.text,
      })),
      { role: 'user', content: transcript },
    ],
    tools: buildOpenAiVoiceTools(),
  });

  if (functionCalls.length === 0) {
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
