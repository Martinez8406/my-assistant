import {
  ChatMessage,
  MemoryItem,
  TaskItem,
  ReminderItem,
  CallLogItem,
  BusyState,
} from '../types';
import { authHeaders, getAccessToken } from './supabaseClient';

export interface AppStateData {
  hasDatabase: boolean;
  memories?: MemoryItem[];
  tasks?: TaskItem[];
  reminders?: ReminderItem[];
  callLogs?: CallLogItem[];
  messages?: ChatMessage[];
  busyState?: BusyState;
  voiceEnabled?: boolean;
  voiceId?: string;
}

export async function fetchServerState(): Promise<AppStateData | null> {
  try {
    const res = await fetch('/api/state', { headers: await authHeaders() });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.warn('Could not fetch state from server:', err);
    return null;
  }
}

export async function saveMemoryToServer(memory: MemoryItem) {
  try {
    await fetch('/api/memories', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(memory),
    });
  } catch (err) {
    console.warn('Failed to save memory to server:', err);
  }
}

export async function deleteMemoryFromServer(id: string) {
  try {
    await fetch(`/api/memories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await authHeaders(),
    });
  } catch (err) {
    console.warn('Failed to delete memory from server:', err);
  }
}

export async function saveTaskToServer(task: TaskItem) {
  try {
    await fetch('/api/tasks', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(task),
    });
  } catch (err) {
    console.warn('Failed to save task to server:', err);
  }
}

export async function updateTaskStatusOnServer(id: string, status: 'pending' | 'completed') {
  try {
    await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: await authHeaders(),
      body: JSON.stringify({ status }),
    });
  } catch (err) {
    console.warn('Failed to update task status on server:', err);
  }
}

export async function deleteTaskFromServer(id: string) {
  try {
    await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await authHeaders(),
    });
  } catch (err) {
    console.warn('Failed to delete task from server:', err);
  }
}

export async function saveReminderToServer(reminder: ReminderItem) {
  try {
    await fetch('/api/reminders', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(reminder),
    });
  } catch (err) {
    console.warn('Failed to save reminder to server:', err);
  }
}

export async function updateReminderOnServer(
  id: string,
  patch: Partial<Pick<ReminderItem, 'status' | 'date' | 'time' | 'title'>>
) {
  try {
    await fetch(`/api/reminders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: await authHeaders(),
      body: JSON.stringify(patch),
    });
  } catch (err) {
    console.warn('Failed to update reminder on server:', err);
  }
}

export async function sendPresenceToServer(reminders: ReminderItem[]) {
  try {
    await fetch('/api/presence', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({
        reminders: reminders.filter((reminder) => reminder.status === 'active'),
      }),
    });
  } catch (err) {
    console.warn('Failed to send presence to server:', err);
  }
}

export function sendLeavingPresence() {
  try {
    void getAccessToken().then((token) => {
      void fetch('/api/presence', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ leaving: true }),
        keepalive: true,
      });
    });
  } catch {
    // Best-effort on tab close.
  }
}

export async function deleteReminderFromServer(id: string) {
  try {
    await fetch(`/api/reminders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await authHeaders(),
    });
  } catch (err) {
    console.warn('Failed to delete reminder from server:', err);
  }
}

export async function saveMessageToServer(message: ChatMessage) {
  try {
    await fetch('/api/messages', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(message),
    });
  } catch (err) {
    console.warn('Failed to save message to server:', err);
  }
}

export async function saveCallLogToServer(callLog: CallLogItem) {
  try {
    await fetch('/api/call-logs', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(callLog),
    });
  } catch (err) {
    console.warn('Failed to save call log to server:', err);
  }
}

export async function saveSettingToServer(key: string, value: any) {
  try {
    await fetch('/api/settings', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ key, value }),
    });
  } catch (err) {
    console.warn('Failed to save setting to server:', err);
  }
}
