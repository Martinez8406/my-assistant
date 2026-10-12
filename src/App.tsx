import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { DatabaseSliderBar } from './components/DatabaseSliderBar';
import { ConversationView } from './components/ConversationView';
import { InputControl } from './components/InputControl';
import { BusyModeModal } from './components/BusyModeModal';
import { CallSimulatorModal } from './components/CallSimulatorModal';
import { MemoryDrawer } from './components/MemoryDrawer';
import { ReminderAlert } from './components/ReminderAlert';
import {
  ChatMessage,
  MemoryItem,
  TaskItem,
  ReminderItem,
  CallLogItem,
  BusyState,
  AssistantStatus,
} from './types';
import { speakText, stopSpeaking } from './services/speech';
import {
  cancelVoiceRecording,
  isVoiceRecordingSupported,
  startVoiceRecording,
  stopVoiceRecording,
} from './utils/voiceRecorder';
import { categorizeTranscript, transcribeAudio } from './services/voiceProcess';
import {
  playListenStopSound,
  playSuccessChime,
} from './utils/audio';
import { materializeVoiceNotes, processAssistantMessage, ProcessResult } from './services/assistantEngine';
import {
  fetchServerState,
  saveMemoryToServer,
  deleteMemoryFromServer,
  saveTaskToServer,
  updateTaskStatusOnServer,
  deleteTaskFromServer,
  saveReminderToServer,
  updateReminderOnServer,
  deleteReminderFromServer,
  saveMessageToServer,
  saveCallLogToServer,
  saveSettingToServer,
  sendPresenceToServer,
  sendLeavingPresence,
} from './services/apiSync';
import {
  isReminderDue,
  requestReminderNotifications,
  showDesktopReminder,
  snoozeReminderByMinutes,
} from './utils/reminderSchedule';

const DEFAULT_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb';
const VOICE_PREVIEW_TEXT = 'Cześć, tu Twój asystent. Tak będę do Ciebie mówił.';

const INITIAL_MEMORIES: MemoryItem[] = [
  {
    id: 'mem_init_1',
    content: 'Piotr Kowalski jest moim mechanikiem i zajmuje się Volvo.',
    category: 'person',
    createdAt: new Date().toISOString(),
    source: 'voice',
  },
  {
    id: 'mem_init_2',
    content: 'Kod do domofonu to 4821.',
    category: 'code_pin',
    createdAt: new Date().toISOString(),
    source: 'voice',
  },
];

const INITIAL_TASKS: TaskItem[] = [
  {
    id: 'task_init_1',
    title: 'Wysłać fakturę do Marcina',
    status: 'pending',
    createdAt: new Date().toISOString(),
    dueDate: 'dzisiaj',
  },
  {
    id: 'task_init_2',
    title: 'Zadzwonić do mechanika',
    status: 'completed',
    createdAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  },
];

const INITIAL_REMINDERS: ReminderItem[] = [
  {
    id: 'rem_init_1',
    title: 'Zadzwonić do mechanika Piotra',
    date: 'jutro',
    time: '10:00',
    status: 'active',
    createdAt: new Date().toISOString(),
  },
];

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'msg_welcome',
    sender: 'assistant',
    text: 'Cześć. W czym mogę Ci dzisiaj pomóc?',
    timestamp: new Date().toISOString(),
  },
];

export default function App() {
  // State persistence via localStorage + PostgreSQL Sync
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_messages');
      return saved ? JSON.parse(saved) : INITIAL_MESSAGES;
    } catch {
      return INITIAL_MESSAGES;
    }
  });

  const [memories, setMemories] = useState<MemoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_memories');
      return saved ? JSON.parse(saved) : INITIAL_MEMORIES;
    } catch {
      return INITIAL_MEMORIES;
    }
  });

  const [tasks, setTasks] = useState<TaskItem[]>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_tasks');
      return saved ? JSON.parse(saved) : INITIAL_TASKS;
    } catch {
      return INITIAL_TASKS;
    }
  });

  const [reminders, setReminders] = useState<ReminderItem[]>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_reminders');
      return saved ? JSON.parse(saved) : INITIAL_REMINDERS;
    } catch {
      return INITIAL_REMINDERS;
    }
  });

  const [callLogs, setCallLogs] = useState<CallLogItem[]>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_call_logs');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [busyState, setBusyState] = useState<BusyState>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_busy_state');
      if (saved) {
        const parsed: BusyState = JSON.parse(saved);
        if (parsed.isBusy && parsed.untilTimestamp && parsed.untilTimestamp > Date.now()) {
          return parsed;
        }
      }
      return { isBusy: false, untilTimestamp: null };
    } catch {
      return { isBusy: false, untilTimestamp: null };
    }
  });

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_voice_enabled');
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  const [voiceId, setVoiceId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('my_assistant_voice_id');
      return saved && /^[a-zA-Z0-9_-]{8,64}$/.test(saved) ? saved : DEFAULT_VOICE_ID;
    } catch {
      return DEFAULT_VOICE_ID;
    }
  });

  // UI state
  const [status, setStatus] = useState<AssistantStatus>('ready');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [isBusyModalOpen, setIsBusyModalOpen] = useState<boolean>(false);
  const [isCallModalOpen, setIsCallModalOpen] = useState<boolean>(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [drawerInitialTab, setDrawerInitialTab] = useState<'memories' | 'tasks' | 'reminders' | 'calls'>('memories');
  const [triggeredReminder, setTriggeredReminder] = useState<ReminderItem | null>(null);
  const [remainingBusyTime, setRemainingBusyTime] = useState<string>('');
  const remindersRef = useRef(reminders);
  const memoriesRef = useRef(memories);
  const tasksRef = useRef(tasks);
  const messagesRef = useRef(messages);
  const triggeredReminderRef = useRef(triggeredReminder);
  const voiceEnabledRef = useRef(voiceEnabled);
  const voiceIdRef = useRef(voiceId);
  const firedReminderIdsRef = useRef<Set<string>>(new Set());
  const voiceTouchedRef = useRef(false);
  remindersRef.current = reminders;
  memoriesRef.current = memories;
  tasksRef.current = tasks;
  messagesRef.current = messages;
  triggeredReminderRef.current = triggeredReminder;
  voiceEnabledRef.current = voiceEnabled;
  voiceIdRef.current = voiceId;

  // Initial load and periodic cross-device sync from PostgreSQL
  const syncStateFromDatabase = useCallback(() => {
    fetchServerState().then((serverData) => {
      if (serverData && serverData.hasDatabase) {
        if (serverData.memories && serverData.memories.length > 0) {
          setMemories(serverData.memories);
        } else {
          INITIAL_MEMORIES.forEach(saveMemoryToServer);
        }

        if (serverData.tasks && serverData.tasks.length > 0) {
          setTasks(serverData.tasks);
        } else {
          INITIAL_TASKS.forEach(saveTaskToServer);
        }

        if (Array.isArray(serverData.reminders) && serverData.reminders.length > 0) {
          setReminders((prev) => {
            const merged = new Map(prev.map((item) => [item.id, item]));
            for (const item of serverData.reminders!) merged.set(item.id, item);
            return [...merged.values()];
          });
        }

        if (serverData.callLogs && serverData.callLogs.length > 0) {
          setCallLogs(serverData.callLogs);
        }

        if (serverData.messages && serverData.messages.length > 0) {
          setMessages(serverData.messages);
        } else {
          INITIAL_MESSAGES.forEach(saveMessageToServer);
        }

        if (serverData.busyState) {
          setBusyState(serverData.busyState);
        }

        if (!voiceTouchedRef.current && typeof serverData.voiceEnabled === 'boolean') {
          setVoiceEnabled(serverData.voiceEnabled);
        }

        if (
          !voiceTouchedRef.current &&
          typeof serverData.voiceId === 'string' &&
          /^[a-zA-Z0-9_-]{8,64}$/.test(serverData.voiceId)
        ) {
          setVoiceId(serverData.voiceId);
        }
      }
    });
  }, []);

  useEffect(() => {
    syncStateFromDatabase();
    window.addEventListener('focus', syncStateFromDatabase);
    const interval = setInterval(syncStateFromDatabase, 8000);
    return () => {
      window.removeEventListener('focus', syncStateFromDatabase);
      clearInterval(interval);
    };
  }, [syncStateFromDatabase]);

  useEffect(() => {
    const ping = () => {
      void sendPresenceToServer(remindersRef.current);
    };
    ping();
    const interval = setInterval(ping, 8000);
    const onPageHide = () => sendLeavingPresence();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      clearInterval(interval);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Sync to localStorage
  useEffect(() => {
    localStorage.setItem('my_assistant_messages', JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    localStorage.setItem('my_assistant_memories', JSON.stringify(memories));
  }, [memories]);

  useEffect(() => {
    localStorage.setItem('my_assistant_tasks', JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    localStorage.setItem('my_assistant_reminders', JSON.stringify(reminders));
  }, [reminders]);

  useEffect(() => {
    localStorage.setItem('my_assistant_call_logs', JSON.stringify(callLogs));
  }, [callLogs]);

  useEffect(() => {
    localStorage.setItem('my_assistant_busy_state', JSON.stringify(busyState));
    saveSettingToServer('busy_state', busyState);
  }, [busyState]);

  useEffect(() => {
    localStorage.setItem('my_assistant_voice_enabled', JSON.stringify(voiceEnabled));
    saveSettingToServer('voice_enabled', voiceEnabled);
  }, [voiceEnabled]);

  useEffect(() => {
    localStorage.setItem('my_assistant_voice_id', voiceId);
    saveSettingToServer('voice_id', voiceId);
  }, [voiceId]);

  // Busy mode countdown timer
  useEffect(() => {
    if (!busyState.isBusy || !busyState.untilTimestamp) {
      setRemainingBusyTime('');
      return;
    }

    const updateTimer = () => {
      const remainingMs = busyState.untilTimestamp! - Date.now();
      if (remainingMs <= 0) {
        setBusyState({ isBusy: false, untilTimestamp: null });
        setRemainingBusyTime('');
        addSystemMessage('Czas trybu zajętego upłynął. Status powrócił do: Dostępny.');
      } else {
        const totalSec = Math.floor(remainingMs / 1000);
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        setRemainingBusyTime(`${mins}m ${secs < 10 ? '0' : ''}${secs}s`);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [busyState]);

  const addSystemMessage = (text: string) => {
    const sysMsg: ChatMessage = {
      id: 'sys_' + Date.now(),
      sender: 'system',
      text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, sysMsg]);
    saveMessageToServer(sysMsg);
  };

  const fireReminder = useCallback((reminder: ReminderItem) => {
    if (firedReminderIdsRef.current.has(reminder.id)) return;
    firedReminderIdsRef.current.add(reminder.id);

    const triggered: ReminderItem = { ...reminder, status: 'triggered' };
    setReminders((prev) => prev.map((item) => (item.id === reminder.id ? triggered : item)));
    setTriggeredReminder(triggered);
    updateReminderOnServer(reminder.id, { status: 'triggered' });
    showDesktopReminder(triggered);
    void fetch('/api/phone-alerts/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reminder),
    }).catch(() => {
      // Phone push is best-effort; in-app alert still shows.
    });

    const sysMsg: ChatMessage = {
      id: 'sys_rem_' + Date.now(),
      sender: 'system',
      text: `Przypomnienie: ${reminder.title} (${reminder.time})`,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, sysMsg]);
    saveMessageToServer(sysMsg);

    if (voiceEnabledRef.current) {
      speakText(`Przypomnienie. ${reminder.title}`, undefined, undefined, voiceIdRef.current);
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (triggeredReminderRef.current) return;
      const due = remindersRef.current.find(
        (reminder) => isReminderDue(reminder) && !firedReminderIdsRef.current.has(reminder.id)
      );
      if (due) fireReminder(due);
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [fireReminder]);

  const persistAssistantResult = useCallback((result: ProcessResult) => {
    const memoriesToAdd = result.newMemories?.length
      ? result.newMemories
      : result.newMemory
        ? [result.newMemory]
        : [];
    const tasksToAdd = result.newTasks?.length
      ? result.newTasks
      : result.newTask
        ? [result.newTask]
        : [];
    const remindersToAdd = result.newReminders?.length
      ? result.newReminders
      : result.newReminder
        ? [result.newReminder]
        : [];
    const completedIds = result.completedTaskIds?.length
      ? result.completedTaskIds
      : result.completedTaskId
        ? [result.completedTaskId]
        : [];

    if (memoriesToAdd.length) {
      setMemories((prev) => [...prev, ...memoriesToAdd]);
      memoriesToAdd.forEach(saveMemoryToServer);
    }
    if (tasksToAdd.length) {
      setTasks((prev) => [...prev, ...tasksToAdd]);
      tasksToAdd.forEach(saveTaskToServer);
    }
    if (remindersToAdd.length) {
      setReminders((prev) => [...prev, ...remindersToAdd]);
      remindersToAdd.forEach(saveReminderToServer);
      requestReminderNotifications();
      void sendPresenceToServer(remindersToAdd);
    }
    if (result.updatedReminders?.length) {
      const updates = result.updatedReminders;
      setReminders((prev) =>
        prev.map((reminder) => {
          const update = updates.find((item) => item.id === reminder.id);
          return update ? { ...reminder, ...update.patch, status: update.patch.status || 'active' } : reminder;
        })
      );
      updates.forEach((update) => {
        firedReminderIdsRef.current.delete(update.id);
        updateReminderOnServer(update.id, { ...update.patch, status: update.patch.status || 'active' });
      });
      requestReminderNotifications();
      void sendPresenceToServer(
        remindersRef.current
          .map((reminder) => {
            const update = updates.find((item) => item.id === reminder.id);
            return update ? { ...reminder, ...update.patch, status: update.patch.status || 'active' } : reminder;
          })
          .filter((reminder) => reminder.status === 'active')
      );
    }
    if (completedIds.length) {
      const doneAt = new Date().toISOString();
      setTasks((prev) =>
        prev.map((task) =>
          completedIds.includes(task.id)
            ? { ...task, status: 'completed', completedAt: doneAt }
            : task
        )
      );
      completedIds.forEach((id) => updateTaskStatusOnServer(id, 'completed'));
    }

    const assistantMsg: ChatMessage = {
      id: 'asst_' + Date.now(),
      sender: 'assistant',
      text: result.reply,
      timestamp: new Date().toISOString(),
      actionMeta: result.actionMeta,
    };
    setMessages((prev) => [...prev, assistantMsg]);
    saveMessageToServer(assistantMsg);
    playSuccessChime();

    if (voiceEnabledRef.current) {
      setStatus('speaking');
      speakText(
        result.reply,
        () => setStatus('speaking'),
        () => setStatus('ready'),
        voiceIdRef.current
      );
    } else {
      setStatus('ready');
    }
  }, []);

  // Main message processor
  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!text.trim()) return;

      stopSpeaking();

      const userMsg: ChatMessage = {
        id: 'user_' + Date.now(),
        sender: 'user',
        text: text.trim(),
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, userMsg]);
      saveMessageToServer(userMsg);
      setIsThinking(true);
      setStatus('thinking');

      try {
        const result = await processAssistantMessage(
          text,
          memories,
          tasks,
          reminders,
          messages
        );
        persistAssistantResult(result);
      } catch (err) {
        console.error('Error handling message:', err);
        const errorMsg: ChatMessage = {
          id: 'asst_err_' + Date.now(),
          sender: 'assistant',
          text: 'Przepraszam, wystąpił chwilowy błąd podczas przetwarzania. Spróbuj ponownie.',
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, errorMsg]);
        saveMessageToServer(errorMsg);
        setStatus('ready');
      } finally {
        setIsThinking(false);
      }
    },
    [memories, tasks, reminders, messages, persistAssistantResult]
  );

  const micHoldRef = useRef(false);
  const listenSessionRef = useRef(0);
  const isListeningRef = useRef(isListening);
  isListeningRef.current = isListening;

  const processVoiceInBackground = useCallback(
    async (transcript: string) => {
      try {
        const categorized = await categorizeTranscript(transcript, {
          memories: memoriesRef.current,
          tasks: tasksRef.current,
          reminders: remindersRef.current,
          conversationHistory: messagesRef.current,
        });

        if (categorized.useFallback || categorized.notes.length === 0) {
          const result = await processAssistantMessage(
            transcript,
            memoriesRef.current,
            tasksRef.current,
            remindersRef.current,
            messagesRef.current
          );
          persistAssistantResult(result);
          return;
        }

        persistAssistantResult(
          materializeVoiceNotes(
            categorized.notes,
            tasksRef.current,
            categorized.reply,
            remindersRef.current
          )
        );
      } catch (err) {
        console.error('Voice categorize failed:', err);
        addSystemMessage('Nie udało się zinterpretować nagrania. Spróbuj ponownie albo wpisz polecenie.');
        setStatus('ready');
      } finally {
        setIsThinking(false);
        setInterimTranscript('');
      }
    },
    [persistAssistantResult]
  );

  const processAudio = useCallback(
    async (blob: Blob, session: number) => {
      setIsThinking(true);
      setStatus('thinking');
      setInterimTranscript('Rozpoznaję mowę...');

      try {
        const transcript = await transcribeAudio(blob);
        if (listenSessionRef.current !== session) return;
        if (!transcript) {
          addSystemMessage('Nie usłyszałem wypowiedzi. Dotknij mikrofon, mów, a potem dotknij ponownie.');
          setStatus('ready');
          setIsThinking(false);
          setInterimTranscript('');
          return;
        }

        const userMsg: ChatMessage = {
          id: 'user_' + Date.now(),
          sender: 'user',
          text: transcript,
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, userMsg]);
        saveMessageToServer(userMsg);
        setInterimTranscript('');
        await processVoiceInBackground(transcript);
      } catch (err) {
        console.error('Voice transcribe failed:', err);
        if (listenSessionRef.current !== session) return;
        const detail = err instanceof Error ? err.message : '';
        addSystemMessage(
          detail && !/failed to fetch|networkerror/i.test(detail)
            ? detail
            : 'Nie udało się rozpoznać mowy. Sprawdź mikrofon i połączenie, albo wpisz polecenie.'
        );
        setStatus('ready');
        setIsThinking(false);
        setInterimTranscript('');
      }
    },
    [processVoiceInBackground]
  );

  const handleStartListening = useCallback(() => {
    if (micHoldRef.current || isThinking) return;
    if (!isVoiceRecordingSupported()) {
      addSystemMessage('Ta przeglądarka nie obsługuje nagrywania dźwięku. Możesz pisać na klawiaturze.');
      return;
    }

    micHoldRef.current = true;
    const session = ++listenSessionRef.current;
    stopSpeaking();
    setInterimTranscript('');

    void startVoiceRecording()
      .then(() => {
        if (listenSessionRef.current !== session) {
          cancelVoiceRecording();
          return;
        }
        setIsListening(true);
        setStatus('listening');
      })
      .catch((err: unknown) => {
        console.warn('Voice recording error:', err);
        if (listenSessionRef.current !== session) return;
        micHoldRef.current = false;
        setIsListening(false);
        setStatus('ready');
        const message =
          err instanceof Error && /NotAllowed|Permission/i.test(err.name + err.message)
            ? 'Brak zgody na mikrofon. Zezwól w przeglądarce i spróbuj ponownie.'
            : 'Nie udało się uruchomić mikrofonu. Sprawdź urządzenie audio.';
        addSystemMessage(message);
      });
  }, [isThinking]);

  const handleStopListening = useCallback(() => {
    if (!micHoldRef.current && !isListeningRef.current) return;
    micHoldRef.current = false;
    const session = listenSessionRef.current;
    setIsListening(false);
    playListenStopSound();

    void stopVoiceRecording().then((blob) => {
      if (listenSessionRef.current !== session) return;
      if (!blob) {
        setStatus((prev) => (prev === 'listening' ? 'ready' : prev));
        return;
      }
      void processAudio(blob, session);
    });
  }, [processAudio]);

  const handleToggleListening = useCallback(() => {
    if (micHoldRef.current || isListeningRef.current) {
      handleStopListening();
      return;
    }
    handleStartListening();
  }, [handleStartListening, handleStopListening]);

  useEffect(() => {
    return () => {
      cancelVoiceRecording();
    };
  }, []);

  // Toggle Task Completion
  const handleToggleTask = (taskId: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const newStatus = t.status === 'completed' ? 'pending' : 'completed';
          updateTaskStatusOnServer(taskId, newStatus);
          return {
            ...t,
            status: newStatus,
            completedAt: newStatus === 'completed' ? new Date().toISOString() : undefined,
          };
        }
        return t;
      })
    );
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    deleteTaskFromServer(taskId);
  };

  const handleAddTask = (title: string) => {
    const newTask: TaskItem = {
      id: 'task_' + Date.now(),
      title,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [...prev, newTask]);
    saveTaskToServer(newTask);
    playSuccessChime();
  };

  const handleDeleteMemory = (memoryId: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== memoryId));
    deleteMemoryFromServer(memoryId);
  };

  const handleAddMemory = (content: string) => {
    const newMem: MemoryItem = {
      id: 'mem_' + Date.now(),
      content,
      category: 'general',
      createdAt: new Date().toISOString(),
      source: 'text',
    };
    setMemories((prev) => [...prev, newMem]);
    saveMemoryToServer(newMem);
    playSuccessChime();
  };

  const handleDeleteReminder = (reminderId: string) => {
    setReminders((prev) => prev.filter((r) => r.id !== reminderId));
    deleteReminderFromServer(reminderId);
    firedReminderIdsRef.current.delete(reminderId);
    if (triggeredReminderRef.current?.id === reminderId) {
      setTriggeredReminder(null);
    }
  };

  const handleTestReminder = (reminder: ReminderItem) => {
    setTriggeredReminder(reminder);
  };

  const handleDismissReminder = () => {
    const reminder = triggeredReminderRef.current;
    setTriggeredReminder(null);
    if (!reminder || reminder.status === 'active') return;
    const dismissed: ReminderItem = { ...reminder, status: 'dismissed' };
    setReminders((prev) => prev.map((item) => (item.id === reminder.id ? dismissed : item)));
    updateReminderOnServer(reminder.id, { status: 'dismissed' });
  };

  const handleSnoozeReminder = () => {
    const reminder = triggeredReminderRef.current;
    setTriggeredReminder(null);
    if (!reminder) return;
    firedReminderIdsRef.current.delete(reminder.id);
    const snoozed = snoozeReminderByMinutes(reminder, 5);
    setReminders((prev) => prev.map((item) => (item.id === reminder.id ? snoozed : item)));
    updateReminderOnServer(reminder.id, {
      status: 'active',
      date: snoozed.date,
      time: snoozed.time,
    });
  };

  // Activate Busy Mode
  const handleActivateBusy = (durationMinutes: number) => {
    const until = Date.now() + durationMinutes * 60 * 1000;
    const nextBusyState = {
      isBusy: true,
      untilTimestamp: until,
      durationMinutes,
    };
    setBusyState(nextBusyState);
    saveSettingToServer('busy_state', nextBusyState);
    addSystemMessage(
      `Włączono tryb zajęty na ${durationMinutes} min. Status: Asystent przejmuje moje telefony.`
    );
  };

  const handleCancelBusy = () => {
    const nextBusyState = { isBusy: false, untilTimestamp: null };
    setBusyState(nextBusyState);
    saveSettingToServer('busy_state', nextBusyState);
    addSystemMessage('Zakończono tryb zajęty. Status: Dostępny.');
  };

  // Simulated Call Completed
  const handleCallCompleted = (callLog: CallLogItem) => {
    setCallLogs((prev) => [callLog, ...prev]);
    saveCallLogToServer(callLog);

    const callMsg: ChatMessage = {
      id: 'call_msg_' + Date.now(),
      sender: 'assistant',
      text: `Odebrałem połączenie od ${callLog.caller} w sprawie: ${callLog.subject}.`,
      timestamp: new Date().toISOString(),
      actionMeta: {
        type: 'call_summary',
        title: 'Nowa wiadomość telefoniczna',
        data: callLog,
      },
    };

    setMessages((prev) => [...prev, callMsg]);
    saveMessageToServer(callMsg);

    if (callLog.actionTask) {
      const newTask: TaskItem = {
        id: 'task_call_' + Date.now(),
        title: callLog.actionTask,
        description: `Z połączenia od: ${callLog.caller} (${callLog.subject})`,
        status: 'pending',
        createdAt: new Date().toISOString(),
        dueDate: 'jutro rano',
      };
      setTasks((prev) => [newTask, ...prev]);
      saveTaskToServer(newTask);
    }
  };

  return (
    <div className="flex h-screen w-full bg-[#fdfcfb] text-[#1a1a1a] font-sans overflow-hidden">
      {/* Desktop Left Sidebar */}
      <Sidebar
        status={status}
        busyState={busyState}
        tasks={tasks}
        memories={memories}
        onToggleTask={handleToggleTask}
        onOpenBusyModal={() => setIsBusyModalOpen(true)}
        onCancelBusy={handleCancelBusy}
        remainingBusyTime={remainingBusyTime}
        onOpenDrawer={(tab) => {
          setDrawerInitialTab(tab);
          setIsDrawerOpen(true);
        }}
      />

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col relative h-full overflow-hidden">
        {/* Top Header */}
        <Header
          status={status}
          busyState={busyState}
          onOpenBusyModal={() => setIsBusyModalOpen(true)}
          onOpenCallModal={() => setIsCallModalOpen(true)}
          onToggleDrawer={(tab) => {
            if (tab) setDrawerInitialTab(tab);
            setIsDrawerOpen(true);
          }}
          voiceEnabled={voiceEnabled}
          onToggleVoice={() => {
            voiceTouchedRef.current = true;
            setVoiceEnabled((v) => !v);
          }}
          voiceId={voiceId}
          onVoiceChange={(nextVoiceId) => {
            voiceTouchedRef.current = true;
            setVoiceId(nextVoiceId);
          }}
          onPreviewVoice={(nextVoiceId) => {
            voiceTouchedRef.current = true;
            setVoiceId(nextVoiceId);
            speakText(
              VOICE_PREVIEW_TEXT,
              () => setStatus('speaking'),
              () => setStatus('ready'),
              nextVoiceId
            );
          }}
          memoryCount={memories.length}
          taskCount={tasks.filter((t) => t.status === 'pending').length}
          remainingBusyTime={remainingBusyTime}
          onCancelBusy={handleCancelBusy}
        />

        {/* Universal Database Slider Bar (Visible on desktop & mobile under Header) */}
        <DatabaseSliderBar
          memories={memories}
          tasks={tasks}
          reminders={reminders}
          callLogs={callLogs}
          onOpenDrawer={(tab) => {
            setDrawerInitialTab(tab);
            setIsDrawerOpen(true);
          }}
        />

        {/* Center Conversation & Input Stage */}
        <main className="flex-1 flex flex-col overflow-hidden relative">
          <ConversationView
            messages={messages}
            onQuickPrompt={handleSendMessage}
            onToggleTask={handleToggleTask}
            tasks={tasks}
            isThinking={isThinking}
          />

          <InputControl
            onSendMessage={handleSendMessage}
            isListening={isListening}
            interimTranscript={interimTranscript}
            onToggleListening={handleToggleListening}
            status={status}
            disabled={isThinking}
          />
        </main>
      </div>

      {/* Modals & Drawers */}
      <BusyModeModal
        isOpen={isBusyModalOpen}
        onClose={() => setIsBusyModalOpen(false)}
        onActivate={handleActivateBusy}
      />

      <CallSimulatorModal
        isOpen={isCallModalOpen}
        onClose={() => setIsCallModalOpen(false)}
        onCallCompleted={handleCallCompleted}
      />

      <MemoryDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        initialTab={drawerInitialTab}
        memories={memories}
        tasks={tasks}
        reminders={reminders}
        callLogs={callLogs}
        onDeleteMemory={handleDeleteMemory}
        onAddMemory={handleAddMemory}
        onToggleTask={handleToggleTask}
        onDeleteTask={handleDeleteTask}
        onAddTask={handleAddTask}
        onDeleteReminder={handleDeleteReminder}
        onTestReminder={handleTestReminder}
      />

      {/* Reminder Alert Banner */}
      <ReminderAlert
        activeReminder={triggeredReminder}
        onDismiss={handleDismissReminder}
        onSnooze={handleSnoozeReminder}
      />
    </div>
  );
}
