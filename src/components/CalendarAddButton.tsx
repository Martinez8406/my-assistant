import React from 'react';
import { CalendarPlus } from 'lucide-react';
import { ReminderItem, TaskItem } from '../types';
import { openGoogleCalendarUrl, reminderCalendarUrl, taskCalendarUrl } from '../utils/googleCalendar';

type CalendarAddButtonProps =
  | { kind: 'reminder'; item: Pick<ReminderItem, 'title' | 'date' | 'time'>; compact?: boolean }
  | { kind: 'task'; item: Pick<TaskItem, 'title' | 'description' | 'dueDate' | 'dueTime'>; compact?: boolean };

export const CalendarAddButton: React.FC<CalendarAddButtonProps> = ({ kind, item, compact }) => {
  const url = kind === 'reminder' ? reminderCalendarUrl(item) : taskCalendarUrl(item);
  if (!url) return null;

  return (
    <button
      type="button"
      onClick={() => openGoogleCalendarUrl(url)}
      className={
        compact
          ? 'rounded-full p-1.5 text-[#8c857d] hover:bg-white hover:text-[#1a1a1a]'
          : 'rounded-full border border-[#f0e4d0] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#b45309] hover:bg-[#fffaf0]'
      }
      title="Dodaj do Kalendarza Google"
    >
      {compact ? <CalendarPlus className="h-3.5 w-3.5" /> : 'Kalendarz'}
    </button>
  );
};
