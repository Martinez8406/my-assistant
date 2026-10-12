import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioLines, Check, Play, X } from 'lucide-react';

export type AssistantVoice = {
  voiceId: string;
  name: string;
  category: string;
  gender: string;
};

const FALLBACK_VOICES: AssistantVoice[] = [
  { voiceId: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', category: 'premade', gender: 'male' },
  { voiceId: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', category: 'premade', gender: 'female' },
  { voiceId: 'XB0fDUnXU5powFXDhCwa', name: 'Charlotte', category: 'premade', gender: 'female' },
  { voiceId: 'Xb7hH8MSUJpSbSDYk0k2', name: 'Alice', category: 'premade', gender: 'female' },
  { voiceId: 'nPczCjzI2devNBz1zQrb', name: 'Brian', category: 'premade', gender: 'male' },
  { voiceId: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', category: 'premade', gender: 'male' },
  { voiceId: 'pFZP5JQG7xk7SV2X2K7b', name: 'Lily', category: 'premade', gender: 'female' },
  { voiceId: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica', category: 'premade', gender: 'female' },
];

interface VoicePickerProps {
  voiceId: string;
  onChange: (voiceId: string) => void;
  onPreview: (voiceId: string) => void;
}

function genderLabel(gender: string) {
  if (gender === 'male') return 'męski';
  if (gender === 'female') return 'żeński';
  return '';
}

export const VoicePicker: React.FC<VoicePickerProps> = ({ voiceId, onChange, onPreview }) => {
  const [open, setOpen] = useState(false);
  const [voices, setVoices] = useState<AssistantVoice[]>(FALLBACK_VOICES);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    import('../services/supabaseClient')
      .then(({ authHeaders }) => authHeaders())
      .then((headers) => fetch('/api/tts', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.voices) || data.voices.length === 0) return;
        setVoices(data.voices);
      })
      .catch(() => {
        // Keep the built-in list so the phone menu is never empty.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const selected = voices.find((voice) => voice.voiceId === voiceId);

  const menu = open
    ? createPortal(
        <div className="fixed inset-0 z-[80]" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label="Zamknij listę głosów"
            onClick={() => setOpen(false)}
          />
          <div
            className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-3xl border border-[#e8e4df] bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl sm:inset-auto sm:right-3 sm:top-16 sm:bottom-auto sm:w-80 sm:max-h-[min(24rem,70vh)] sm:rounded-2xl"
            role="dialog"
            aria-label="Głos asystenta"
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8c857d]">
                Głos asystenta
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-2 text-[#8c857d] hover:bg-[#f7f5f2] hover:text-[#1a1a1a]"
                aria-label="Zamknij"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" role="listbox">
              {voices.map((voice) => {
                const active = voice.voiceId === voiceId;
                const gender = genderLabel(voice.gender);
                return (
                  <div
                    key={voice.voiceId}
                    className={`flex items-center gap-1 rounded-xl ${
                      active ? 'bg-[#fffcf5]' : 'hover:bg-[#f7f5f2]'
                    }`}
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(voice.voiceId);
                        setOpen(false);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 px-3 py-3 text-left sm:py-2"
                    >
                      {active ? (
                        <Check className="h-4 w-4 shrink-0 text-[#b45309]" />
                      ) : (
                        <span className="h-4 w-4 shrink-0" />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[#1a1a1a] sm:text-xs">
                          {voice.name}
                        </span>
                        {gender ? (
                          <span className="block text-[11px] text-[#8c857d] sm:text-[10px]">{gender}</span>
                        ) : null}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(voice.voiceId);
                        onPreview(voice.voiceId);
                      }}
                      className="mr-1 rounded-full p-2.5 text-[#8c857d] hover:bg-white hover:text-[#1a1a1a]"
                      title={`Posłuchaj: ${voice.name}`}
                    >
                      <Play className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        id="voice-picker-btn"
        onClick={() => setOpen((value) => !value)}
        className={`flex h-8 sm:h-9 items-center gap-1.5 rounded-full border px-2 sm:px-2.5 transition shrink-0 touch-manipulation ${
          open
            ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white'
            : 'border-[#e8e4df] bg-white text-[#1a1a1a] hover:bg-[#f7f5f2]'
        }`}
        title="Wybierz głos asystenta"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <AudioLines className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
        <span className="max-w-[72px] truncate text-[11px] font-bold tracking-wide sm:max-w-[88px]">
          {selected?.name || 'Głos'}
        </span>
      </button>
      {menu}
    </div>
  );
};
