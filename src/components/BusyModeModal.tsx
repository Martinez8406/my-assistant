import React, { useState } from 'react';
import { X, Clock, ShieldCheck, PhoneForwarded } from 'lucide-react';

interface BusyModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onActivate: (durationMinutes: number) => void;
}

const PRESET_DURATIONS = [
  { label: '30 minut', minutes: 30 },
  { label: '1 godzina', minutes: 60 },
  { label: '2 godziny', minutes: 120 },
];

export const BusyModeModal: React.FC<BusyModeModalProps> = ({ isOpen, onClose, onActivate }) => {
  const [selectedMinutes, setSelectedMinutes] = useState<number>(60);
  const [isCustom, setIsCustom] = useState<boolean>(false);
  const [customValue, setCustomValue] = useState<string>('45');

  if (!isOpen) return null;

  const handleStart = () => {
    const minutes = isCustom ? Math.max(1, parseInt(customValue, 10) || 30) : selectedMinutes;
    onActivate(minutes);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-[#e8e4df] bg-[#fdfcfb] p-7 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#e8e4df] pb-4">
          <div>
            <span className="text-[10px] uppercase tracking-widest font-bold text-[#8c857d] block mb-1">
              Status Asystenta
            </span>
            <h3 className="font-serif text-2xl text-[#1a1a1a]">
              Tryb „Jestem zajęty”
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-[#8c857d] hover:bg-[#f7f5f2] hover:text-[#1a1a1a] transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="mt-5 space-y-5">
          <p className="text-xs leading-relaxed text-[#5a5651]">
            Wybierz czas trwania. Asystent odbierze Twoje telefony, zarejestruje notatkę i utworzy dla Ciebie zadanie.
          </p>

          {/* Presets */}
          <div className="grid grid-cols-3 gap-2.5">
            {PRESET_DURATIONS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                onClick={() => {
                  setSelectedMinutes(preset.minutes);
                  setIsCustom(false);
                }}
                className={`rounded-2xl border p-3.5 text-center transition ${
                  !isCustom && selectedMinutes === preset.minutes
                    ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white shadow-xs'
                    : 'border-[#e8e4df] bg-white text-[#1a1a1a] hover:bg-[#f7f5f2]'
                }`}
              >
                <Clock className="mx-auto mb-1.5 h-4 w-4" />
                <span className="text-xs font-semibold block">{preset.label}</span>
              </button>
            ))}
          </div>

          {/* Custom Duration Option */}
          <div className="rounded-2xl border border-[#e8e4df] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#1a1a1a]">
                <input
                  type="radio"
                  name="duration_type"
                  checked={isCustom}
                  onChange={() => setIsCustom(true)}
                  className="accent-[#1a1a1a]"
                />
                <span>Własny czas</span>
              </label>
              {isCustom && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    value={customValue}
                    onChange={(e) => setCustomValue(e.target.value)}
                    className="w-16 rounded-lg border border-[#e8e4df] px-2 py-1 text-center text-xs font-bold text-[#1a1a1a] outline-none focus:border-[#1a1a1a]"
                  />
                  <span className="text-xs text-[#8c857d]">min</span>
                </div>
              )}
            </div>
          </div>

          {/* Note */}
          <div className="flex items-start gap-2 rounded-xl bg-[#f7f5f2] border border-[#e8e4df] p-3 text-[11px] text-[#8c857d]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1a1a1a]" />
            <span>
              Po upływie wybranego czasu status automatycznie powraca do „Dostępny”.
            </span>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-[#e8e4df] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-5 py-2.5 text-xs font-semibold text-[#8c857d] hover:text-[#1a1a1a]"
          >
            Anuluj
          </button>
          <button
            type="button"
            onClick={handleStart}
            className="rounded-full bg-[#1a1a1a] px-6 py-2.5 text-xs font-bold tracking-widest uppercase text-white shadow-xs transition hover:bg-black active:scale-95"
          >
            Włącz tryb zajęty
          </button>
        </div>
      </div>
    </div>
  );
};
