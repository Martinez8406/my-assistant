export interface MemoryItem {
  id: string;
  content: string;
  category?: 'person' | 'location' | 'code_pin' | 'date' | 'general';
  createdAt: string;
  source?: 'voice' | 'text' | 'call';
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  status: 'pending' | 'completed';
  createdAt: string;
  dueDate?: string;
  dueTime?: string;
  completedAt?: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD or descriptive (e.g. "jutro", "2026-08-17")
  time: string; // HH:mm or "10:00"
  status: 'active' | 'triggered' | 'dismissed';
  createdAt: string;
}

export interface CallLogItem {
  id: string;
  caller: string;
  phone?: string;
  subject: string;
  summary: string;
  actionTask?: string;
  timestamp: string;
  transcript: Array<{ speaker: 'caller' | 'assistant'; text: string }>;
}

export type ActionTagType = 'memory_added' | 'task_added' | 'task_completed' | 'reminder_added' | 'reminder_updated' | 'call_summary' | 'day_summary';

export interface ActionMetadata {
  type: ActionTagType;
  title: string;
  data?: any;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  actionMeta?: ActionMetadata;
}

export interface BusyState {
  isBusy: boolean;
  untilTimestamp: number | null; // epoch ms
  durationMinutes?: number;
}

export type AssistantStatus = 'ready' | 'listening' | 'thinking' | 'speaking' | 'busy';

export type VoiceNoteType = 'MEMORY' | 'TASK' | 'REMINDER' | 'REMINDER_UPDATE' | 'TASK_COMPLETE' | 'REPLY';

export interface VoiceMappedNote {
  type: VoiceNoteType;
  content: string;
  metadata?: {
    category?: MemoryItem['category'];
    description?: string;
    dueDate?: string;
    dueTime?: string;
    date?: string;
    time?: string;
    taskId?: string;
    reminderId?: string;
    append?: string;
    item?: string;
  };
}
