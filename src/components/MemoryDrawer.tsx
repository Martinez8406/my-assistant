import React, { useEffect, useState } from 'react';
import { X, Database, Trash2, Plus, CheckCircle2, Circle, Copy, Check, Clock, Brain, CheckSquare, Bell, PhoneCall } from 'lucide-react';
import { MemoryItem, TaskItem, ReminderItem, CallLogItem } from '../types';
import { CalendarAddButton } from './CalendarAddButton';

interface MemoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'memories' | 'tasks' | 'reminders' | 'calls';
  memories: MemoryItem[];
  tasks: TaskItem[];
  reminders: ReminderItem[];
  callLogs: CallLogItem[];
  onDeleteMemory: (id: string) => void;
  onAddMemory: (content: string) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onAddTask: (title: string) => void;
  onDeleteReminder: (id: string) => void;
  onTestReminder: (reminder: ReminderItem) => void;
}

export const MemoryDrawer: React.FC<MemoryDrawerProps> = ({
  isOpen,
  onClose,
  initialTab = 'memories',
  memories,
  tasks,
  reminders,
  callLogs,
  onDeleteMemory,
  onAddMemory,
  onToggleTask,
  onDeleteTask,
  onAddTask,
  onDeleteReminder,
  onTestReminder,
}) => {
  const [activeTab, setActiveTab] = useState<'memories' | 'tasks' | 'reminders' | 'calls'>(initialTab);
  const [newMemoryInput, setNewMemoryInput] = useState('');
  const [newTaskInput, setNewTaskInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [phoneTopic, setPhoneTopic] = useState('');
  const [phoneSubscribeUrl, setPhoneSubscribeUrl] = useState('');
  const [phoneTestStatus, setPhoneTestStatus] = useState<'idle' | 'sending' | 'ok' | 'error'>('idle');

  // Sync initialTab when modal opens
  React.useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'reminders') return;
    import('../services/supabaseClient')
      .then(({ authHeaders }) => authHeaders())
      .then((headers) => fetch('/api/phone-alerts', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.topic) return;
        setPhoneTopic(data.topic);
        setPhoneSubscribeUrl(data.subscribeUrl || '');
      })
      .catch(() => {
        // Phone alerts stay optional if the server is unavailable.
      });
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handlePhoneTest = async () => {
    setPhoneTestStatus('sending');
    try {
      const { authHeaders } = await import('../services/supabaseClient');
      const res = await fetch('/api/phone-alerts/test', { method: 'POST', headers: await authHeaders() });
      const data = await res.json();
      setPhoneTestStatus(data?.success ? 'ok' : 'error');
    } catch {
      setPhoneTestStatus('error');
    }
    setTimeout(() => setPhoneTestStatus('idle'), 4000);
  };

  const handleCreateMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryInput.trim()) return;
    onAddMemory(newMemoryInput.trim());
    setNewMemoryInput('');
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskInput.trim()) return;
    onAddTask(newTaskInput.trim());
    setNewTaskInput('');
  };

  const tabs = [
    {
      id: 'memories' as const,
      label: 'Pamięć',
      icon: Brain,
      count: memories.length,
    },
    {
      id: 'tasks' as const,
      label: 'Zadania',
      icon: CheckSquare,
      count: tasks.filter((t) => t.status === 'pending').length,
    },
    {
      id: 'reminders' as const,
      label: 'Przypomnienia',
      icon: Bell,
      count: reminders.length,
    },
    {
      id: 'calls' as const,
      label: 'Telefon',
      icon: PhoneCall,
      count: callLogs.length,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#e8e4df] bg-[#fdfcfb] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#e8e4df] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-[#1a1a1a]" />
            <h2 className="text-xs uppercase tracking-[0.2em] font-bold text-[#1a1a1a]">
              Baza Asystenta
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-[#8c857d] hover:bg-[#f7f5f2] hover:text-[#1a1a1a] transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Horizontal Slider Tab Navigation (Mobile Touch-Scrollable) */}
        <div className="w-full border-b border-[#ded8cb] bg-[#f4f1ea] px-3 py-2.5">
          <div
            className="flex items-center gap-2 overflow-x-auto pb-0.5 scroll-smooth"
            style={{
              display: 'flex',
              overflowX: 'auto',
              WebkitOverflowScrolling: 'touch',
              scrollbarWidth: 'none',
            }}
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-[#1a1a1a] text-white shadow-xs'
                      : 'bg-white border border-[#d6cfc4] text-[#44403c] hover:border-[#1a1a1a]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-white' : 'text-[#78716c]'}`} />
                  <span className="whitespace-nowrap font-medium">{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                      isActive
                        ? 'bg-white/30 text-white'
                        : 'bg-[#ede8df] text-[#44403c] border border-[#d6cfc4]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* TAB 1: MEMORIES */}
          {activeTab === 'memories' && (
            <div className="space-y-3">
              <form onSubmit={handleCreateMemory} className="flex gap-2">
                <input
                  type="text"
                  value={newMemoryInput}
                  onChange={(e) => setNewMemoryInput(e.target.value)}
                  placeholder="Dodaj fakt: np. Kod do bramy to 7733"
                  className="flex-1 rounded-full border border-[#e8e4df] bg-white px-4 py-2 text-xs text-[#1a1a1a] outline-none focus:ring-1 focus:ring-[#1a1a1a]"
                />
                <button
                  type="submit"
                  disabled={!newMemoryInput.trim()}
                  className="rounded-full bg-[#1a1a1a] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40 hover:bg-black transition shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              {memories.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#8c857d]">
                  Brak zapamiętanych informacji. Powiedz asystentowi „Zapamiętaj, że...”
                </div>
              ) : (
                memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="group relative rounded-xl border border-[#e8e4df] bg-white p-4 text-xs shadow-2xs transition hover:border-[#1a1a1a]"
                  >
                    <p className="font-serif text-sm italic leading-relaxed text-[#5a5651] pr-12">
                      &quot;{mem.content}&quot;
                    </p>
                    <div className="mt-2.5 flex items-center justify-between text-[10px] text-[#8c857d]">
                      <span className="rounded-full border border-[#e8e4df] bg-[#f7f5f2] px-2 py-0.5 uppercase tracking-wider font-semibold">
                        {mem.category || 'ogólne'}
                      </span>
                      <span>
                        {new Date(mem.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div className="absolute right-3 top-3 flex items-center gap-1 opacity-80 group-hover:opacity-100">
                      <button
                        onClick={() => handleCopy(mem.content, mem.id)}
                        className="rounded p-1 text-[#8c857d] hover:text-[#1a1a1a]"
                        title="Kopiuj"
                      >
                        {copiedId === mem.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        onClick={() => onDeleteMemory(mem.id)}
                        className="rounded p-1 text-[#8c857d] hover:text-red-600"
                        title="Usuń"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: TASKS */}
          {activeTab === 'tasks' && (
            <div className="space-y-3">
              <form onSubmit={handleCreateTask} className="flex gap-2">
                <input
                  type="text"
                  value={newTaskInput}
                  onChange={(e) => setNewTaskInput(e.target.value)}
                  placeholder="Dodaj nowe zadanie..."
                  className="flex-1 rounded-full border border-[#e8e4df] bg-white px-4 py-2 text-xs text-[#1a1a1a] outline-none focus:ring-1 focus:ring-[#1a1a1a]"
                />
                <button
                  type="submit"
                  disabled={!newTaskInput.trim()}
                  className="rounded-full bg-[#1a1a1a] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40 hover:bg-black transition shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              {tasks.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#8c857d]">
                  Brak zadań. Powiedz „Dodaj do zadań: wysłać raport”.
                </div>
              ) : (
                tasks.map((task) => (
                  <div
                    key={task.id}
                    className={`flex items-start justify-between rounded-xl border p-3.5 text-xs transition ${
                      task.status === 'completed'
                        ? 'border-[#e8e4df] bg-[#f7f5f2] opacity-50'
                        : 'border-[#e8e4df] bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        onClick={() => onToggleTask(task.id)}
                        className="mt-0.5 text-[#8c857d] hover:text-[#1a1a1a]"
                      >
                        {task.status === 'completed' ? (
                          <CheckCircle2 className="h-4 w-4 text-[#1a1a1a]" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>
                      <div>
                        <p
                          className={`font-medium ${
                            task.status === 'completed'
                              ? 'line-through text-[#8c857d]'
                              : 'text-[#1a1a1a]'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.dueDate && (
                          <span className="mt-1 inline-block text-[10px] font-bold uppercase tracking-wider text-[#b45309]">
                            Termin: {task.dueDate}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {task.status !== 'completed' && (
                        <CalendarAddButton kind="task" item={task} compact />
                      )}
                      <button
                        onClick={() => onDeleteTask(task.id)}
                        className="text-[#8c857d] hover:text-red-600 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: REMINDERS */}
          {activeTab === 'reminders' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#1a1a1a]/10 bg-[#fffcf5] p-3.5">
                <div className="flex items-start gap-2.5">
                  <PhoneCall className="mt-0.5 h-4 w-4 text-[#b45309]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#1a1a1a]">Telefon w kieszeni</p>
                    {phoneTopic ? (
                      <button
                        type="button"
                        onClick={() => handleCopy(phoneTopic, 'ntfy-topic')}
                        className="mt-2 flex w-full items-center justify-between rounded-lg border border-[#f0e4d0] bg-white px-2.5 py-1.5 text-left"
                        title="Kopiuj temat"
                      >
                        <code className="truncate text-[11px] font-semibold text-[#1a1a1a]">{phoneTopic}</code>
                        {copiedId === 'ntfy-topic' ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0 text-[#8c857d]" />
                        )}
                      </button>
                    ) : (
                      <p className="mt-2 text-[11px] text-[#8c857d]">Uruchom serwer asystenta, żeby wygenerować temat.</p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {phoneSubscribeUrl && (
                        <a
                          href={phoneSubscribeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold text-[#b45309] underline underline-offset-2"
                        >
                          Otwórz temat
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={handlePhoneTest}
                        disabled={phoneTestStatus === 'sending' || !phoneTopic}
                        className="rounded-full border border-[#f0e4d0] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#b45309] hover:bg-[#fffaf0] disabled:opacity-50"
                      >
                        {phoneTestStatus === 'sending'
                          ? 'Wysyłam...'
                          : phoneTestStatus === 'ok'
                            ? 'Wysłano'
                            : phoneTestStatus === 'error'
                              ? 'Błąd'
                              : 'Test na telefon'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {reminders.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#8c857d]">
                  Brak przypomnień. Powiedz „Ustaw alarm na 14:00” albo „Przypomnij mi za 10 minut...”.
                </div>
              ) : (
                reminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="flex items-start justify-between rounded-xl border border-[#f0e4d0] bg-[#fffcf5] p-3.5 text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <Clock className="mt-0.5 h-4 w-4 text-[#b45309]" />
                      <div>
                        <p className="font-semibold text-[#1a1a1a]">
                          {rem.title}
                        </p>
                        <p className="text-[11px] text-[#b45309] font-medium mt-0.5">
                          {rem.date} o {rem.time}
                          {rem.status === 'active' ? ' · alarm' : rem.status === 'triggered' ? ' · wywołane' : ' · zakończone'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <CalendarAddButton kind="reminder" item={rem} compact />
                      <button
                        onClick={() => onTestReminder(rem)}
                        className="rounded-full border border-[#f0e4d0] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#b45309] hover:bg-[#fffcf5]"
                        title="Wywołaj testowe powiadomienie"
                      >
                        Test
                      </button>
                      <button
                        onClick={() => onDeleteReminder(rem.id)}
                        className="text-[#8c857d] hover:text-red-600 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: CALL LOGS */}
          {activeTab === 'calls' && (
            <div className="space-y-3">
              {callLogs.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#8c857d]">
                  Brak zarejestrowanych połączeń. Użyj przycisku „Symuluj połączenie”.
                </div>
              ) : (
                callLogs.map((call) => (
                  <div
                    key={call.id}
                    className="rounded-xl border border-[#e8e4df] bg-white p-4 text-xs shadow-2xs space-y-2"
                  >
                    <div className="flex items-center justify-between border-b border-[#e8e4df] pb-2">
                      <span className="font-bold text-[#1a1a1a]">
                        {call.caller}
                      </span>
                      <span className="text-[10px] text-[#8c857d]">
                        {new Date(call.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-[#5a5651]">
                      <span className="text-[#8c857d]">Temat: </span>
                      {call.subject}
                    </p>
                    <p className="text-[#1a1a1a] leading-relaxed">
                      {call.summary}
                    </p>
                    {call.actionTask && (
                      <div className="rounded-lg bg-[#f7f5f2] border border-[#e8e4df] p-2 text-[11px] text-[#1a1a1a]">
                        <span className="font-bold text-[#8c857d] uppercase tracking-wider text-[10px] block">Zadanie: </span>
                        {call.actionTask}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
