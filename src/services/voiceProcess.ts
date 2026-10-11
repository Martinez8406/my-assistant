import { ChatMessage, MemoryItem, ReminderItem, TaskItem, VoiceMappedNote } from '../types';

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

export async function transcribeAudio(blob: Blob): Promise<string> {
  const audioBase64 = await blobToBase64(blob);
  const response = await fetch('/api/assistant/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType: blob.type || 'audio/webm',
    }),
  });

  if (!response.ok) {
    throw new Error('Nie udało się rozpoznać mowy');
  }

  const data = await response.json();
  if (data.useFallback) {
    throw new Error(data.error || 'Transkrypcja niedostępna');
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
  const response = await fetch('/api/assistant/categorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transcript,
      memories: context.memories,
      tasks: context.tasks,
      reminders: context.reminders,
      conversationHistory: context.conversationHistory.slice(-6).map((msg) => ({
        sender: msg.sender,
        text: msg.text,
      })),
      currentTime: new Date().toISOString(),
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
