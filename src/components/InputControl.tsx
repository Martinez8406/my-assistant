import React, { useState, useRef, useEffect } from 'react';
import { Mic, ArrowUp } from 'lucide-react';
import { AssistantStatus } from '../types';

interface InputControlProps {
  onSendMessage: (text: string) => void;
  isListening: boolean;
  interimTranscript: string;
  onMicHoldStart: () => void;
  onMicHoldEnd: () => void;
  status: AssistantStatus;
  disabled?: boolean;
}

export const InputControl: React.FC<InputControlProps> = ({
  onSendMessage,
  isListening,
  interimTranscript,
  onMicHoldStart,
  onMicHoldEnd,
  disabled = false,
}) => {
  const [inputText, setInputText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const holdingRef = useRef(false);
  const onMicHoldStartRef = useRef(onMicHoldStart);
  const onMicHoldEndRef = useRef(onMicHoldEnd);
  onMicHoldStartRef.current = onMicHoldStart;
  onMicHoldEndRef.current = onMicHoldEnd;

  const endHold = () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    onMicHoldEndRef.current();
  };

  const startHold = () => {
    if (disabled || holdingRef.current) return;
    holdingRef.current = true;
    onMicHoldStartRef.current();
  };

  useEffect(() => {
    const release = () => {
      if (!holdingRef.current) return;
      holdingRef.current = false;
      onMicHoldEndRef.current();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
      release();
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || disabled) return;
    onSendMessage(inputText.trim());
    setInputText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      handleSubmit(e);
    }
  };

  const handleMicPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    startHold();
  };

  const handleMicPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    endHold();
  };

  const handleMicKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      startHold();
    }
  };

  const handleMicKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      endHold();
    }
  };

  return (
    <div className="sticky bottom-0 z-20 w-full bg-[#fdfcfb]/95 p-4 sm:p-6 backdrop-blur-xs">
      <div className="mx-auto max-w-2xl">
        {/* Live Speech Recognition Overlay / Transcript Preview */}
        {(isListening || !!interimTranscript) && (
          <div className="mb-3 flex items-center justify-center gap-2">
            <div className="flex items-center gap-2 rounded-full border border-red-200 bg-red-50/90 px-4 py-1.5 text-xs text-red-700 shadow-xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500"></span>
              </span>
              <span className="font-medium">
                {isListening
                  ? 'Mów teraz — puść mikrofon, aby wysłać'
                  : interimTranscript}
              </span>
            </div>
          </div>
        )}

        {/* Input Bar & Controls */}
        <form onSubmit={handleSubmit} className="relative flex items-center">
          <div className="relative flex flex-1 items-center bg-[#f7f5f2] border border-[#e8e4df] rounded-full pl-5 pr-2.5 py-1.5 shadow-2xs focus-within:ring-1 focus-within:ring-[#1a1a1a] transition-all">
            <button
              type="button"
              id="voice-mic-button"
              disabled={disabled}
              onPointerDown={handleMicPointerDown}
              onPointerUp={handleMicPointerUp}
              onPointerCancel={handleMicPointerUp}
              onKeyDown={handleMicKeyDown}
              onKeyUp={handleMicKeyUp}
              onContextMenu={(e) => e.preventDefault()}
              className={`mr-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition select-none touch-none ${
                isListening
                  ? 'bg-red-500 text-white shadow-xs animate-pulse scale-110'
                  : 'text-[#8c857d] hover:text-[#1a1a1a] active:scale-95'
              } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
              title="Przytrzymaj, aby mówić"
              aria-pressed={isListening}
            >
              <Mic className="h-4 w-4 pointer-events-none" />
            </button>

            {/* Input field */}
            <input
              ref={inputRef}
              id="assistant-chat-input"
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={disabled}
              placeholder={
                isListening
                  ? 'Słucham Twojego głosu...'
                  : 'Przytrzymaj mikrofon albo wpisz polecenie...'
              }
              className="w-full bg-transparent text-base text-[#1a1a1a] placeholder:text-[#c8c2bc] outline-none py-2.5 font-sans"
            />

            {/* Circular Send Action Button */}
            <button
              type="submit"
              id="send-message-btn"
              disabled={!inputText.trim() || disabled}
              className={`ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e8e4df] bg-white transition shadow-xs ${
                inputText.trim() && !disabled
                  ? 'bg-[#1a1a1a] text-[#1a1a1a] hover:bg-[#1a1a1a] hover:text-white'
                  : 'text-[#c8c2bc] cursor-not-allowed opacity-70'
              }`}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Footer Minimalist Hint */}
        <div className="mt-2.5 flex items-center justify-between px-4 text-[10px] tracking-widest uppercase text-[#8c857d]">
          <span>Przytrzymaj mikrofon, aby mówić</span>
          <span>My Assistant</span>
        </div>
      </div>
    </div>
  );
};
