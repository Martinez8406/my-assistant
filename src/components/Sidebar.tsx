import React from 'react';
import { Check, Database, CheckSquare } from 'lucide-react';
import { AssistantStatus, BusyState, MemoryItem, TaskItem } from '../types';

interface SidebarProps {
  status: AssistantStatus;
  busyState: BusyState;
  tasks: TaskItem[];
  memories: MemoryItem[];
  onToggleTask: (id: string) => void;
  onOpenBusyModal: () => void;
  onCancelBusy: () => void;
  remainingBusyTime?: string;
  onOpenDrawer: (tab: 'memories' | 'tasks' | 'reminders' | 'calls') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  status,
  busyState,
  tasks,
  memories,
  onToggleTask,
  onOpenBusyModal,
  onCancelBusy,
  remainingBusyTime,
  onOpenDrawer,
}) => {
  const latestMemory = memories.length > 0 ? memories[memories.length - 1] : null;

  return (
    <aside className="hidden lg:flex w-[320px] bg-[#f7f5f2] border-r border-[#e8e4df] flex-col p-8 shrink-0 h-screen sticky top-0">
      {/* Brand Header */}
      <div className="mb-10">
        <h1 className="text-xs uppercase tracking-[0.2em] font-bold text-[#8c857d] mb-2">
          My Assistant
        </h1>
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              busyState.isBusy
                ? 'bg-amber-500 animate-pulse'
                : status === 'listening'
                ? 'bg-red-500 animate-ping'
                : status === 'thinking'
                ? 'bg-blue-500 animate-pulse'
                : status === 'speaking'
                ? 'bg-emerald-500 animate-bounce'
                : 'bg-emerald-500 animate-pulse'
            }`}
          />
          <span className="text-sm font-semibold text-[#1a1a1a]">
            {busyState.isBusy ? 'Tryb zajęty' : 'Dostępny'}
          </span>
        </div>
      </div>

      {/* Main Sections */}
      <div className="flex-1 space-y-8 overflow-y-auto pr-1">
        {/* Tasks Section */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[10px] uppercase tracking-widest font-bold text-[#8c857d]">
              Ostatnie Zadania
            </h2>
            <button
              onClick={() => onOpenDrawer('tasks')}
              className="text-[10px] uppercase tracking-wider font-semibold text-[#8c857d] hover:text-[#1a1a1a]"
            >
              Wszystkie ({tasks.length})
            </button>
          </div>

          <div className="space-y-3">
            {tasks.length === 0 ? (
              <p className="text-xs text-[#8c857d]">Brak aktywnych zadań</p>
            ) : (
              tasks.slice(0, 4).map((task) => (
                <div
                  key={task.id}
                  onClick={() => onToggleTask(task.id)}
                  className={`flex items-start gap-3 group cursor-pointer transition ${
                    task.status === 'completed' ? 'opacity-40' : ''
                  }`}
                >
                  <div
                    className={`w-4 h-4 mt-0.5 rounded flex items-center justify-center transition ${
                      task.status === 'completed'
                        ? 'bg-[#1a1a1a]'
                        : 'border border-[#c8c2bc] group-hover:border-[#1a1a1a] bg-white'
                    }`}
                  >
                    {task.status === 'completed' && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                  </div>
                  <p
                    className={`text-sm leading-tight ${
                      task.status === 'completed' ? 'line-through text-[#8c857d]' : 'text-[#1a1a1a]'
                    }`}
                  >
                    {task.title}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Memory Quote Card */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[10px] uppercase tracking-widest font-bold text-[#8c857d]">
              Pamięć
            </h2>
            <button
              onClick={() => onOpenDrawer('memories')}
              className="text-[10px] uppercase tracking-wider font-semibold text-[#8c857d] hover:text-[#1a1a1a]"
            >
              Baza ({memories.length})
            </button>
          </div>

          {latestMemory ? (
            <div className="p-4 bg-white border border-[#e8e4df] rounded-xl text-sm italic font-serif text-[#5a5651] shadow-2xs leading-relaxed">
              &quot;{latestMemory.content}&quot;
            </div>
          ) : (
            <div className="p-4 bg-white/70 border border-[#e8e4df] rounded-xl text-xs text-[#8c857d]">
              Powiedz asystentowi: „Zapamiętaj, że...”
            </div>
          )}
        </div>
      </div>

      {/* Busy Mode Trigger at Bottom */}
      <div className="mt-auto pt-6 border-t border-[#e8e4df]">
        {busyState.isBusy ? (
          <button
            onClick={onCancelBusy}
            className="w-full py-4 px-6 bg-amber-600 text-white rounded-full text-xs font-bold tracking-widest uppercase hover:bg-amber-700 transition-colors shadow-xs active:scale-95"
          >
            Zakończ Zajęty {remainingBusyTime ? `(${remainingBusyTime})` : ''}
          </button>
        ) : (
          <button
            onClick={onOpenBusyModal}
            className="w-full py-4 px-6 bg-[#1a1a1a] text-white rounded-full text-xs font-bold tracking-widest uppercase hover:bg-black transition-colors shadow-xs active:scale-95"
          >
            Jestem Zajęty
          </button>
        )}
        <p className="text-[10px] text-center mt-3 text-[#8c857d] uppercase tracking-wider">
          Asystent przejmie Twoje telefony
        </p>
      </div>
    </aside>
  );
};
