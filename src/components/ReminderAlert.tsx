import React, { useEffect } from 'react';
import { X, Check, Bell } from 'lucide-react';
import { ReminderItem } from '../types';
import { playReminderChime } from '../utils/audio';

interface ReminderAlertProps {
  activeReminder: ReminderItem | null;
  onDismiss: () => void;
  onSnooze: () => void;
}

export const ReminderAlert: React.FC<ReminderAlertProps> = ({
  activeReminder,
  onDismiss,
  onSnooze,
}) => {
  useEffect(() => {
    if (activeReminder) {
      playReminderChime();
    }
  }, [activeReminder]);

  if (!activeReminder) return null;

  return (
    <div className="fixed top-6 right-6 z-50 max-w-sm animate-in fade-in slide-in-from-top-4 duration-300">
      <div className="rounded-3xl border-2 border-[#1a1a1a] bg-[#fffcf5] p-5 shadow-2xl">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1a1a1a] text-white shadow-md">
            <Bell className="h-5 w-5 animate-bounce" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h4 className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#b45309]">
                Przypomnienie
              </h4>
              <span className="text-[11px] font-bold text-[#8c857d]">
                {activeReminder.time}
              </span>
            </div>
            <p className="mt-1 font-serif text-lg font-medium text-[#1a1a1a]">
              {activeReminder.title}
            </p>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="flex items-center gap-1 rounded-full bg-[#1a1a1a] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-black transition"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Wykonano</span>
              </button>
              <button
                type="button"
                onClick={onSnooze}
                className="rounded-full border border-[#e8e4df] bg-white px-3.5 py-2 text-xs font-semibold text-[#5a5651] hover:bg-[#f7f5f2]"
              >
                Odłóż (+5m)
              </button>
            </div>
          </div>
          <button
            onClick={onDismiss}
            className="text-[#8c857d] hover:text-[#1a1a1a]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
