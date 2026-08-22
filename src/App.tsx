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
import {
  startSpeechRecognition,
  stopSpeechRecognition,
  speakText,
  stopSpeaking,
} from './services/speech';
import {
  playListenStopSound,
  playSuccessChime,
} from './utils/audio';
import { processAssistantMessage } from './services/assistantEngine';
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
  const triggeredReminderRef = useRef(triggeredReminder);
  const voiceEnabledRef = useRef(voiceEnabled);
  const firedReminderIdsRef = useRef<Set<string>>(new Set());
  remindersRef.current = reminders;
  triggeredReminderRef.current = triggeredReminder;
  voiceEnabledRef.current = voiceEnabled;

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

        if (serverData.reminders && serverData.reminders.length > 0) {
          setReminders(serverData.reminders);
        } else {
          INITIAL_REMINDERS.forEach(saveReminderToServer);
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

        if (typeof serverData.voiceEnabled === 'boolean') {
          setVoiceEnabled(serverData.voiceEnabled);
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
      speakText(`Przypomnienie. ${reminder.title}`);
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

        if (result.newMemory) {
          setMemories((prev) => [...prev, result.newMemory!]);
          saveMemoryToServer(result.newMemory!);
        }

        if (result.newTask) {
          setTasks((prev) => [...prev, result.newTask!]);
          saveTaskToServer(result.newTask!);
        }

        if (result.newReminder) {
          setReminders((prev) => [...prev, result.newReminder!]);
          saveReminderToServer(result.newReminder!);
          requestReminderNotifications();
          void sendPresenceToServer([result.newReminder!]);
        }

        if (result.completedTaskId) {
          setTasks((prev) =>
            prev.map((t) =>
              t.id === result.completedTaskId
                ? { ...t, status: 'completed', completedAt: new Date().toISOString() }
                : t
            )
          );
          updateTaskStatusOnServer(result.completedTaskId, 'completed');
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

        if (voiceEnabled) {
          setStatus('speaking');
          speakText(
            result.reply,
            () => setStatus('speaking'),
            () => setStatus('ready')
          );
        } else {
          setStatus('ready');
        }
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
    [memories, tasks, reminders, messages, voiceEnabled]
  );

  const micHoldRef = useRef(false);
  const listenSessionRef = useRef(0);
  const isListeningRef = useRef(isListening);
  isListeningRef.current = isListening;

  const handleStartListening = useCallback(() => {
    if (micHoldRef.current || isThinking) return;
    micHoldRef.current = true;
    const session = ++listenSessionRef.current;

    // Stop any TTS first — playing audio often kills Chrome SpeechRecognition.
    stopSpeaking();
    setInterimTranscript('');
    const started = startSpeechRecognition(
      (interim) => {
        if (listenSessionRef.current !== session) return;
        setInterimTranscript(interim);
      },
      (final) => {
        if (final.trim()) {
          handleSendMessage(final.trim());
        }
        if (listenSessionRef.current !== session) return;
        micHoldRef.current = false;
        setIsListening(false);
        setStatus('ready');
        playListenStopSound();
      },
      () => {
        if (listenSessionRef.current !== session) return;
        setIsListening(true);
        setStatus('listening');
      },
      () => {
        if (listenSessionRef.current !== session) return;
        micHoldRef.current = false;
        setIsListening(false);
        setStatus((prev) => (prev === 'listening' ? 'ready' : prev));
      },
      (err) => {
        console.warn('Speech recognition error:', err);
        if (listenSessionRef.current !== session) return;
        micHoldRef.current = false;
        setIsListening(false);
        setStatus('ready');
        addSystemMessage(err);
      }
    );

    if (!started) {
      if (listenSessionRef.current === session) {
        micHoldRef.current = false;
        setIsListening(false);
      }
    }
  }, [handleSendMessage, isThinking]);

  const handleStopListening = useCallback(() => {
    if (!micHoldRef.current && !isListeningRef.current) return;
    micHoldRef.current = false;
    stopSpeechRecognition();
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
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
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
            onMicHoldStart={handleStartListening}
            onMicHoldEnd={handleStopListening}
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
