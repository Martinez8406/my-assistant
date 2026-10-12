import React from 'react';
import { Volume2, VolumeX, Database, Clock, LogOut } from 'lucide-react';
import { AssistantStatus, BusyState } from '../types';
import { VoicePicker } from './VoicePicker';

interface HeaderProps {
  status: AssistantStatus;
  busyState: BusyState;
  onOpenBusyModal: () => void;
  onOpenCallModal: () => void;
  onToggleDrawer: (tab?: 'memories' | 'tasks' | 'reminders' | 'calls') => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  voiceId: string;
  onVoiceChange: (voiceId: string) => void;
  onPreviewVoice: (voiceId: string) => void;
  memoryCount: number;
  taskCount: number;
  remainingBusyTime?: string;
  onCancelBusy: () => void;
  userEmail?: string;
  onSignOut?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  status,
  busyState,
  onOpenBusyModal,
  onOpenCallModal,
  onToggleDrawer,
  voiceEnabled,
  onToggleVoice,
  voiceId,
  onVoiceChange,
  onPreviewVoice,
  memoryCount,
  taskCount,
  remainingBusyTime,
  onCancelBusy,
  userEmail,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-30 w-full bg-[#fdfcfb]/95 backdrop-blur-xs border-b border-[#e8e4df]">
      <div className="flex h-16 items-center justify-between px-3 sm:px-8">
        {/* Left Side: Mobile Identity & Quick Status */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="lg:hidden flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                busyState.isBusy
                  ? 'bg-amber-500 animate-pulse'
                  : status === 'listening'
                  ? 'bg-red-500 animate-ping'
                  : status === 'thinking'
                  ? 'bg-blue-500 animate-pulse'
                  : 'bg-emerald-500 animate-pulse'
              }`}
            />
            <span className="text-[11px] sm:text-xs uppercase tracking-[0.2em] font-bold text-[#1a1a1a] truncate max-w-[100px] sm:max-w-none">
              Asystent
            </span>
          </div>

          <div className="hidden sm:flex lg:hidden items-center">
            {busyState.isBusy ? (
              <span className="text-xs font-semibold text-amber-700">
                Przejmuje telefony {remainingBusyTime ? `(${remainingBusyTime})` : ''}
              </span>
            ) : (
              <span className="text-xs text-[#8c857d]">
                {status === 'listening'
                  ? 'Słucham...'
                  : status === 'thinking'
                  ? 'Przetwarzam...'
                  : status === 'speaking'
                  ? 'Odpowiadam...'
                  : 'Dostępny'}
              </span>
            )}
          </div>
        </div>

        {/* Right Side: Action Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-3 ml-auto">
          {/* Mobile Busy Button */}
          <div className="lg:hidden">
            {busyState.isBusy ? (
              <button
                onClick={onCancelBusy}
                className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800"
              >
                <Clock className="h-3 w-3 animate-spin" />
                <span>Zakończ</span>
              </button>
            ) : (
              <button
                onClick={onOpenBusyModal}
                className="flex items-center gap-1 rounded-full border border-[#e8e4df] bg-white px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1a1a1a]"
              >
                <span>Zajęty</span>
              </button>
            )}
          </div>

          {/* Simulate Call Button */}
          <button
            id="simulate-call-btn"
            onClick={onOpenCallModal}
            className="flex items-center gap-1.5 bg-[#fffcf5] border border-[#f0e4d0] px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full shadow-2xs hover:shadow-xs transition-all active:scale-95 group"
            title="Symuluj przychodzące połączenie telefoniczne"
          >
            <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-orange-500 rounded-full animate-ping shrink-0" />
            <span className="text-[11px] sm:text-xs font-bold text-[#b45309] tracking-wide whitespace-nowrap">
              <span className="hidden sm:inline">Symuluj </span>połączenie
            </span>
          </button>

          {/* Drawer Quick Access Button - Clearly visible on all screen sizes */}
          <button
            id="open-drawer-btn"
            onClick={() => onToggleDrawer()}
            className="flex items-center gap-1.5 rounded-full border border-[#1a1a1a] bg-[#1a1a1a] text-white px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-bold tracking-wider hover:bg-black transition shadow-2xs active:scale-95"
            title="Otwórz Bazę Asystenta (Pamięć, Zadania, Przypomnienia, Połączenia)"
          >
            <Database className="h-3.5 w-3.5 text-white shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">Baza</span>
            <span className="rounded-full bg-white/20 px-1.5 py-0.2 text-[10px] font-bold text-white">
              {memoryCount + taskCount}
            </span>
          </button>

          {onSignOut ? (
            <button
              type="button"
              onClick={onSignOut}
              className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-[#e8e4df] bg-white text-[#1a1a1a] hover:bg-[#f7f5f2]"
              title={userEmail ? `Wyloguj (${userEmail})` : 'Wyloguj'}
            >
              <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          ) : null}

          <VoicePicker
            voiceId={voiceId}
            onChange={onVoiceChange}
            onPreview={onPreviewVoice}
          />

          {/* Voice Output Toggle */}
          <button
            id="toggle-voice-btn"
            onClick={onToggleVoice}
            className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition shrink-0 ${
              voiceEnabled
                ? 'border-[#e8e4df] bg-white text-[#1a1a1a] hover:bg-[#f7f5f2]'
                : 'border-[#e8e4df] bg-[#f7f5f2] text-[#8c857d]'
            }`}
            title={voiceEnabled ? 'Głos asystenta włączony' : 'Głos asystenta wyciszony'}
          >
            {voiceEnabled ? <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
};
