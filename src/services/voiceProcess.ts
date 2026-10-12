import { ChatMessage, MemoryItem, ReminderItem, TaskItem, VoiceMappedNote } from '../types';
import { formatAssistantClock } from '../utils/reminderSchedule';

export interface VoiceCategorizeResult {
  notes: VoiceMappedNote[];
  reply: string;
  useFallback?: boolean;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Nie udało się odczytać nagrania'));
    reader.readAsDataURL(blob);
  });
}

function audioMimeType(blob: Blob): string {
  const raw = String(blob.type || '')
    .toLowerCase()
    .split(';')[0]
    .trim();
  if (raw.includes('webm')) return 'audio/webm';
  if (raw.includes('mp4') || raw.includes('m4a')) return 'audio/mp4';
  if (raw.includes('ogg') || raw.includes('oga')) return 'audio/ogg';
  if (raw.includes('mpeg') || raw.includes('mp3')) return 'audio/mpeg';
  if (raw.includes('wav')) return 'audio/wav';
  if (raw.startsWith('audio/')) return raw;
  return 'audio/webm';
}

export async function transcribeAudio(blob: Blob): Promise<string> {
  const audioBase64 = await blobToBase64(blob);
  if (audioBase64.length > 3_500_000) {
    throw new Error('Nagranie jest za długie na serwer produkcyjny. Powiedz krócej i spróbuj ponownie.');
  }

  const { authHeaders } = await import('./supabaseClient');
  const response = await fetch('/api/assistant/transcribe', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({
      audioBase64,
      mimeType: audioMimeType(blob),
    }),
  });

  if (response.status === 413) {
    throw new Error('Nagranie jest za duże. Powiedz krócej i spróbuj ponownie.');
  }

  let data: { transcript?: string; useFallback?: boolean; error?: string } = {};
  try {
    data = await response.json();
  } catch {
    throw new Error('Nie udało się rozpoznać mowy');
  }

  if (!response.ok || data.useFallback) {
    throw new Error(data.error || 'Nie udało się rozpoznać mowy');
  }
  return String(data.transcript || '').trim();
}

export async function categorizeTranscript(
  transcript: string,
  context: {
    memories: MemoryItem[];
    tasks: TaskItem[];
    reminders: ReminderItem[];
    conversationHistory: ChatMessage[];
  }
): Promise<VoiceCategorizeResult> {
  const { authHeaders } = await import('./supabaseClient');
  const response = await fetch('/api/assistant/categorize', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({
      transcript,
      memories: context.memories,
      tasks: context.tasks,
      reminders: context.reminders,
      conversationHistory: context.conversationHistory.slice(-6).map((msg) => ({
        sender: msg.sender,
        text: msg.text,
      })),
      currentTime: formatAssistantClock(),
    }),
  });

  if (!response.ok) {
    return { notes: [], reply: '', useFallback: true };
  }

  const data = await response.json();
  if (data.useFallback) {
    return { notes: [], reply: '', useFallback: true };
  }

  return {
    notes: Array.isArray(data.notes) ? data.notes : [],
    reply: String(data.reply || ''),
  };
}
