import React, { useRef } from 'react';
import { Brain, CheckSquare, Bell, PhoneCall, ChevronLeft, ChevronRight } from 'lucide-react';
import { MemoryItem, TaskItem, ReminderItem, CallLogItem } from '../types';

interface DatabaseSliderBarProps {
  memories: MemoryItem[];
  tasks: TaskItem[];
  reminders: ReminderItem[];
  callLogs: CallLogItem[];
  onOpenDrawer: (tab: 'memories' | 'tasks' | 'reminders' | 'calls') => void;
}

export const DatabaseSliderBar: React.FC<DatabaseSliderBarProps> = ({
  memories,
  tasks,
  reminders,
  callLogs,
  onOpenDrawer,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pendingTasksCount = tasks.filter((t) => t.status === 'pending').length;

  const categories = [
    {
      id: 'memories' as const,
      label: 'Pamięć',
      subtitle: `${memories.length} ${memories.length === 1 ? 'fakt' : memories.length >= 2 && memories.length <= 4 ? 'fakty' : 'faktów'}`,
      icon: Brain,
      count: memories.length,
      bgActive: 'bg-black text-white',
      badgeBg: 'bg-white/20 text-white',
    },
    {
      id: 'tasks' as const,
      label: 'Zadania',
      subtitle: `${pendingTasksCount} ${pendingTasksCount === 1 ? 'aktywne' : 'aktywnych'}`,
      icon: CheckSquare,
      count: pendingTasksCount,
      bgActive: 'bg-emerald-800 text-white',
      badgeBg: 'bg-emerald-950/40 text-white',
    },
    {
      id: 'reminders' as const,
      label: 'Przypomnienia',
      subtitle: `${reminders.length} ${reminders.length === 1 ? 'ustawione' : 'ustawionych'}`,
      icon: Bell,
      count: reminders.length,
      bgActive: 'bg-amber-800 text-white',
      badgeBg: 'bg-amber-950/40 text-white',
    },
    {
      id: 'calls' as const,
      label: 'Telefon',
      subtitle: `${callLogs.length} ${callLogs.length === 1 ? 'rozmowa' : 'rozmów'}`,
      icon: PhoneCall,
      count: callLogs.length,
      bgActive: 'bg-[#403d39] text-white',
      badgeBg: 'bg-white/20 text-white',
    },
  ];

  const scrollLeft = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: -200, behavior: 'smooth' });
    }
  };

  const scrollRight = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: 200, behavior: 'smooth' });
    }
  };

  return (
    <div
      id="main-database-slider"
      className="w-full bg-[#f6f4ee] border-b border-[#ded7ca] px-3 sm:px-6 py-2.5 shrink-0 z-20 shadow-2xs"
    >
      <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
        {/* Left Label */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 animate-pulse" />
          <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#1a1a1a]">
            Baza Asystenta:
          </span>
        </div>

        {/* Scroll Arrows + Horizontal Slider */}
        <div className="relative flex items-center flex-1 min-w-0">
          {/* Left Arrow (Visible on desktop/larger screens) */}
          <button
            type="button"
            onClick={scrollLeft}
            className="hidden sm:flex items-center justify-center h-7 w-7 rounded-full bg-white border border-[#d6cfc4] text-[#44403c] hover:bg-[#ede8de] active:scale-95 transition shrink-0 mr-1 shadow-2xs"
            title="Przewiń w lewo"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {/* Slider Container */}
          <div
            ref={scrollContainerRef}
            className="flex items-center gap-2 overflow-x-auto py-1 px-1 scroll-smooth w-full"
            style={{
              scrollbarWidth: 'none',
              WebkitOverflowScrolling: 'touch',
              display: 'flex',
            }}
          >
            {categories.map((cat) => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onOpenDrawer(cat.id)}
                  className="group flex shrink-0 items-center gap-2.5 rounded-xl border border-[#d6cfc4] bg-white px-3.5 py-2 text-xs font-semibold text-[#1a1a1a] shadow-xs hover:border-[#1a1a1a] hover:shadow-sm active:scale-95 transition-all"
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#f0ebe1] text-[#44403c] group-hover:bg-[#1a1a1a] group-hover:text-white transition-colors">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                  </div>
                  <div className="text-left flex flex-col">
                    <span className="font-bold text-[#1a1a1a] text-xs leading-tight whitespace-nowrap">
                      {cat.label}
                    </span>
                    <span className="text-[10px] text-[#78716c] leading-tight whitespace-nowrap font-normal">
                      {cat.subtitle}
                    </span>
                  </div>
                  <span className="ml-1 rounded-full bg-[#1a1a1a] px-2 py-0.5 text-[11px] font-extrabold text-white">
                    {cat.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Arrow (Visible on desktop/larger screens) */}
          <button
            type="button"
            onClick={scrollRight}
            className="hidden sm:flex items-center justify-center h-7 w-7 rounded-full bg-white border border-[#d6cfc4] text-[#44403c] hover:bg-[#ede8de] active:scale-95 transition shrink-0 ml-1 shadow-2xs"
            title="Przewiń w prawo"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
