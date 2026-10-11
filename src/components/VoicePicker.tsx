import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, Play } from 'lucide-react';

export type AssistantVoice = {
  voiceId: string;
  name: string;
  category: string;
  gender: string;
};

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
  const [voices, setVoices] = useState<AssistantVoice[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/tts')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.voices)) return;
        setVoices(data.voices);
      })
      .catch(() => {
        // Fallback list is unused until the menu opens with an empty state.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const selected = voices.find((voice) => voice.voiceId === voiceId);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        id="voice-picker-btn"
        onClick={() => setOpen((value) => !value)}
        className={`flex h-8 sm:h-9 items-center gap-1.5 rounded-full border px-2 sm:px-2.5 transition shrink-0 ${
          open
            ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white'
            : 'border-[#e8e4df] bg-white text-[#1a1a1a] hover:bg-[#f7f5f2]'
        }`}
        title="Wybierz głos asystenta"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <AudioLines className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
        <span className="hidden sm:inline max-w-[88px] truncate text-[11px] font-bold tracking-wide">
          {selected?.name || 'Głos'}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-[#e8e4df] bg-white p-2 shadow-lg z-50">
          <p className="px-2 pt-1 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#8c857d]">
            Głos asystenta
          </p>
          <div className="max-h-64 overflow-y-auto" role="listbox">
            {voices.length === 0 ? (
              <p className="px-2 py-3 text-xs text-[#8c857d]">Ładuję listę głosów…</p>
            ) : (
              voices.map((voice) => {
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
                      className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left"
                    >
                      {active ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#b45309]" />
                      ) : (
                        <span className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-[#1a1a1a]">
                          {voice.name}
                        </span>
                        {gender ? (
                          <span className="block text-[10px] text-[#8c857d]">{gender}</span>
                        ) : null}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(voice.voiceId);
                        onPreview(voice.voiceId);
                      }}
                      className="mr-1 rounded-full p-1.5 text-[#8c857d] hover:bg-white hover:text-[#1a1a1a]"
                      title={`Posłuchaj: ${voice.name}`}
                    >
                      <Play className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
