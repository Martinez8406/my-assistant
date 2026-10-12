import React, { useState, useEffect } from 'react';
import { X, PhoneCall, Bot, User, CheckCircle2 } from 'lucide-react';
import { CallLogItem } from '../types';
import { startPhoneRingTone, stopPhoneRingTone, playSuccessChime } from '../utils/audio';

interface CallSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCallCompleted: (callLog: CallLogItem) => void;
}

const SCENARIOS = [
  {
    id: 'default',
    caller: 'Piotr Kowalski',
    phone: '+48 601 234 567',
    subject: 'Strona internetowa',
    tag: 'Główny scenariusz MVP',
  },
  {
    id: 'mechanic',
    caller: 'Tomasz (Mechanik)',
    phone: '+48 502 987 654',
    subject: 'Odbiór samochodu z serwisu',
    tag: 'Warsztat',
  },
  {
    id: 'doctor',
    caller: 'Przychodnia Medyczna',
    phone: '+48 22 800 11 22',
    subject: 'Potwierdzenie wizyty',
    tag: 'Rejestracja',
  },
];

export const CallSimulatorModal: React.FC<CallSimulatorModalProps> = ({
  isOpen,
  onClose,
  onCallCompleted,
}) => {
  const [selectedScenario, setSelectedScenario] = useState('default');
  const [stage, setStage] = useState<'ringing' | 'in_call' | 'finished'>('ringing');
  const [transcriptIndex, setTranscriptIndex] = useState<number>(0);
  const [callData, setCallData] = useState<CallLogItem | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStage('ringing');
      setTranscriptIndex(0);
      startPhoneRingTone();
      fetchCallData(selectedScenario);
    } else {
      stopPhoneRingTone();
    }
    return () => {
      stopPhoneRingTone();
    };
  }, [isOpen, selectedScenario]);

  const fetchCallData = async (scenario: string) => {
    try {
      const { authHeaders } = await import('../services/supabaseClient');
      const res = await fetch('/api/assistant/simulate-call', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ scenarioType: scenario }),
      });
      if (res.ok) {
        const data = await res.json();
        setCallData({
          ...data,
          id: 'call_' + Date.now(),
          timestamp: new Date().toISOString(),
        });
      }
    } catch {
      // Local fallback call data
      setCallData({
        id: 'call_' + Date.now(),
        caller: 'Piotr Kowalski',
        phone: '+48 601 234 567',
        subject: 'Strona internetowa',
        summary: 'Piotr potrzebuje zmian na stronie internetowej do piątku i prosi o kontakt jutro rano.',
        actionTask: 'Oddzwonić do Piotra jutro rano w sprawie zmian na stronie',
        timestamp: new Date().toISOString(),
        transcript: [
          { speaker: 'caller', text: 'Dzień dobry, chciałem porozmawiać z Marcinem.' },
          { speaker: 'assistant', text: 'Dzień dobry. Marcin jest obecnie niedostępny. Mogę przekazać mu wiadomość. W czym mogę pomóc?' },
          { speaker: 'caller', text: 'Chodzi o stronę internetową. Proszę powiedzieć, że potrzebuję zmian do piątku i żeby oddzwonił jutro rano.' },
          { speaker: 'assistant', text: 'Oczywiście, zapisałem wiadomość: zmiany na stronie do piątku i prośba o kontakt jutro rano. Przekażę Marcinowi od razu po powrocie. Miłego dnia!' },
        ],
      });
    }
  };

  const handleAnswerCall = () => {
    stopPhoneRingTone();
    setStage('in_call');
    setTranscriptIndex(1);
  };

  useEffect(() => {
    if (stage === 'in_call' && callData) {
      if (transcriptIndex < callData.transcript.length) {
        const timer = setTimeout(() => {
          setTranscriptIndex((prev) => prev + 1);
        }, 2200);
        return () => clearTimeout(timer);
      } else {
        const endTimer = setTimeout(() => {
          setStage('finished');
          playSuccessChime();
        }, 1500);
        return () => clearTimeout(endTimer);
      }
    }
  }, [stage, transcriptIndex, callData]);

  const handleFinishAndSave = () => {
    if (callData) {
      onCallCompleted(callData);
    }
    onClose();
  };

  if (!isOpen) return null;

  const currentScenarioMeta = SCENARIOS.find((s) => s.id === selectedScenario) || SCENARIOS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[#e8e4df] bg-[#fdfcfb] text-[#1a1a1a] shadow-2xl">
        {/* Top Control Bar */}
        <div className="flex items-center justify-between border-b border-[#e8e4df] px-6 py-4 bg-[#f7f5f2]">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-orange-500 animate-ping" />
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8c857d]">
              Symulator Połączenia
            </span>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-[#8c857d] hover:bg-white hover:text-[#1a1a1a] transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scenario Selector */}
        {stage === 'ringing' && (
          <div className="border-b border-[#e8e4df] bg-white px-6 py-3">
            <label className="mb-1.5 block text-[10px] uppercase tracking-wider font-bold text-[#8c857d]">
              Wybierz dzwoniącego:
            </label>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  onClick={() => setSelectedScenario(sc.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    selectedScenario === sc.id
                      ? 'bg-[#1a1a1a] text-white'
                      : 'border border-[#e8e4df] bg-[#f7f5f2] text-[#5a5651] hover:bg-white'
                  }`}
                >
                  {sc.caller}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Ringing Screen */}
        {stage === 'ringing' && (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="relative mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-orange-100 ring-8 ring-orange-50 animate-pulse">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#1a1a1a] text-white shadow-md">
                <PhoneCall className="h-6 w-6 animate-bounce" />
              </div>
            </div>

            <h3 className="font-serif text-3xl font-light text-[#1a1a1a]">
              {currentScenarioMeta.caller}
            </h3>
            <p className="text-xs text-[#8c857d] mt-1">{currentScenarioMeta.phone}</p>
            <p className="mt-3 text-xs font-semibold text-[#b45309]">
              Temat: {currentScenarioMeta.subject}
            </p>

            <div className="mt-8 flex w-full max-w-xs items-center justify-center">
              <button
                type="button"
                onClick={handleAnswerCall}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1a1a1a] py-3.5 text-xs font-bold tracking-widest uppercase text-white shadow-md transition hover:bg-black active:scale-95"
              >
                <Bot className="h-4 w-4" />
                <span>Asystent odbiera</span>
              </button>
            </div>
          </div>
        )}

        {/* In-Call Live Transcript Stage */}
        {stage === 'in_call' && callData && (
          <div className="flex flex-col px-6 py-6">
            <div className="mb-4 flex items-center justify-between border-b border-[#e8e4df] pb-3">
              <div>
                <p className="text-sm font-semibold text-[#1a1a1a]">{callData.caller}</p>
                <p className="text-xs text-[#8c857d]">Rozmowa prowadzona przez Asystenta...</p>
              </div>
              <div className="flex items-center gap-1.5 rounded-full bg-red-50 border border-red-200 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-red-600">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-ping" />
                <span>Połączenie</span>
              </div>
            </div>

            {/* Conversation Bubbles */}
            <div className="h-64 space-y-3 overflow-y-auto pr-1">
              {callData.transcript.slice(0, transcriptIndex).map((item, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2.5 ${
                    item.speaker === 'assistant' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                      item.speaker === 'assistant'
                        ? 'rounded-tr-xs bg-[#1a1a1a] text-white'
                        : 'rounded-tl-xs bg-[#f7f5f2] border border-[#e8e4df] text-[#1a1a1a]'
                    }`}
                  >
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-60 mb-0.5">
                      {item.speaker === 'assistant' ? 'Asystent' : callData.caller}
                    </p>
                    <p>{item.text}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-center text-xs text-[#8c857d]">
              <span className="animate-pulse">Asystent rejestruje notatkę i zadanie...</span>
            </div>
          </div>
        )}

        {/* Finished / Summary Stage */}
        {stage === 'finished' && callData && (
          <div className="p-6">
            <div className="mb-4 flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-semibold">Rozmowa zakończona i podsumowana!</span>
            </div>

            {/* Card Preview */}
            <div className="rounded-2xl border border-[#e8e4df] bg-white p-5 text-xs space-y-2 shadow-xs">
              <div className="border-b border-[#e8e4df] pb-2 font-bold uppercase tracking-widest text-[#8c857d] text-[10px]">
                NOWA WIADOMOŚĆ
              </div>
              <div>
                <span className="text-[#8c857d]">Od: </span>
                <span className="font-semibold text-[#1a1a1a]">{callData.caller}</span>
              </div>
              <div>
                <span className="text-[#8c857d]">Temat: </span>
                <span className="font-semibold text-[#1a1a1a]">{callData.subject}</span>
              </div>
              <div>
                <span className="text-[#8c857d]">Podsumowanie: </span>
                <p className="mt-1 text-[#1a1a1a] leading-relaxed">{callData.summary}</p>
              </div>
              {callData.actionTask && (
                <div className="mt-3 rounded-xl bg-[#f7f5f2] border border-[#e8e4df] p-3 text-[#1a1a1a]">
                  <span className="font-bold text-[10px] uppercase tracking-wider text-[#8c857d] block mb-1">
                    Zadanie:
                  </span>
                  <span>{callData.actionTask}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleFinishAndSave}
              className="mt-6 w-full rounded-full bg-[#1a1a1a] py-3.5 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-black active:scale-95 shadow-xs"
            >
              Dodaj do czatu i zadań
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
