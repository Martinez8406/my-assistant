import React, { useEffect, useRef } from 'react';
import { Bot, User, CheckCircle2, Clock, Bookmark, PhoneIncoming } from 'lucide-react';
import { ChatMessage, TaskItem } from '../types';
import { CalendarAddButton } from './CalendarAddButton';

interface ConversationViewProps {
  messages: ChatMessage[];
  onQuickPrompt: (text: string) => void;
  onToggleTask: (taskId: string) => void;
  tasks: TaskItem[];
  isThinking: boolean;
}

const QUICK_SUGGESTIONS = [
  { label: 'Zapamiętaj, że...', prompt: 'Zapamiętaj, że Piotr Kowalski jest moim mechanikiem.' },
  { label: 'Kto jest moim mechanikiem?', prompt: 'Kto jest moim mechanikiem?' },
  { label: 'Dodaj do zadań: faktura', prompt: 'Dodaj do zadań: wysłać fakturę.' },
  { label: 'Przypomnij jutro o 10', prompt: 'Przypomnij mi jutro o 10, żeby zadzwonić do mechanika.' },
  { label: 'Co mam dzisiaj zaplanowane?', prompt: 'Co mam dzisiaj zaplanowane?' },
  { label: 'Gdzie jutro jadę?', prompt: 'Gdzie jutro jadę?' },
];

export const ConversationView: React.FC<ConversationViewProps> = ({
  messages,
  onQuickPrompt,
  onToggleTask,
  isThinking,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-10">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Bold Typography Hero Greeting */}
        <div className="pt-4 pb-6">
          <h2 className="font-serif text-5xl sm:text-6xl md:text-7xl lg:text-[84px] font-light leading-[0.9] tracking-tight text-[#1a1a1a] mb-3">
            Cześć. <br />
            <span className="italic text-[#8c857d]">W czym mogę Ci dzisiaj pomóc?</span>
          </h2>
          <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-[#8c857d]">
            Powiedz to raz. Ja będę pamiętać.
          </p>
        </div>

        {/* Message Feed */}
        <div className="space-y-6">
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';
            const isSystem = msg.sender === 'system';

            if (isSystem) {
              return (
                <div key={msg.id} className="flex justify-center my-3">
                  <div className="rounded-full border border-[#e8e4df] bg-[#f7f5f2] px-4 py-1.5 text-[11px] font-medium tracking-wide text-[#8c857d]">
                    {msg.text}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-2`}
              >
                {/* Bubble */}
                <div
                  className={`px-6 py-4 rounded-2xl ${
                    isUser
                      ? 'bg-[#f7f5f2] border border-[#e8e4df] text-[#1a1a1a] max-w-[85%]'
                      : 'bg-white border border-[#e8e4df] text-[#1a1a1a] shadow-xs max-w-[92%]'
                  }`}
                >
                  <p className="text-sm leading-relaxed whitespace-pre-line font-normal text-[#1a1a1a]">
                    {msg.text}
                  </p>
                </div>

                {/* Structured Action Cards Attached to Assistant Messages */}
                {msg.actionMeta && (
                  <div className="w-full max-w-[92%]">
                    {/* Memory Saved Card */}
                    {msg.actionMeta.type === 'memory_added' && (
                      <div className="rounded-xl border border-[#e8e4df] bg-white p-4 text-xs">
                        <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-widest text-[#8c857d]">
                          <Bookmark className="h-3.5 w-3.5" />
                          <span>Zapisano w pamięci</span>
                        </div>
                        <p className="mt-2 font-serif text-sm italic text-[#5a5651]">
                          &quot;{msg.actionMeta.data?.content}&quot;
                        </p>
                      </div>
                    )}

                    {/* Task Added Card */}
                    {msg.actionMeta.type === 'task_added' && (
                      <div className="rounded-xl border border-[#e8e4df] bg-[#f7f5f2] p-4 text-xs text-[#1a1a1a]">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-widest text-[#8c857d]">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                            <span>Nowe zadanie</span>
                          </div>
                          {msg.actionMeta.data?.id && (
                            <button
                              onClick={() => onToggleTask(msg.actionMeta!.data.id)}
                              className="text-[11px] font-semibold text-[#8c857d] underline hover:text-[#1a1a1a]"
                            >
                              Oznacz jako zrobione
                            </button>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-[#1a1a1a]">
                          {msg.actionMeta.data?.title}
                        </p>
                        {msg.actionMeta.data?.title && (
                          <div className="mt-2">
                            <CalendarAddButton kind="task" item={msg.actionMeta.data} />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Reminder Added Card */}
                    {msg.actionMeta.type === 'reminder_updated' && (
                      <div className="rounded-xl border border-[#e8e4df] bg-[#fffcf5] p-4 text-xs text-[#1a1a1a]">
                        <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-widest text-[#b45309]">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Zmieniono przypomnienie ({msg.actionMeta.data?.date}, {msg.actionMeta.data?.time})</span>
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-[#1a1a1a]">
                          {msg.actionMeta.data?.title}
                        </p>
                        {msg.actionMeta.data?.title && msg.actionMeta.data?.date && (
                          <div className="mt-2">
                            <CalendarAddButton kind="reminder" item={msg.actionMeta.data} />
                          </div>
                        )}
                      </div>
                    )}

                    {msg.actionMeta.type === 'reminder_added' && (
                      <div className="rounded-xl border border-[#e8e4df] bg-[#fffcf5] p-4 text-xs text-[#1a1a1a]">
                        <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-widest text-[#b45309]">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Przypomnienie ({msg.actionMeta.data?.date}, {msg.actionMeta.data?.time})</span>
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-[#1a1a1a]">
                          {msg.actionMeta.data?.title}
                        </p>
                        {msg.actionMeta.data?.title && msg.actionMeta.data?.date && (
                          <div className="mt-2">
                            <CalendarAddButton kind="reminder" item={msg.actionMeta.data} />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Call Summary Card */}
                    {msg.actionMeta.type === 'call_summary' && msg.actionMeta.data && (
                      <div className="rounded-2xl border-2 border-[#1a1a1a] bg-white p-5 shadow-sm">
                        <div className="flex items-center justify-between border-b border-[#e8e4df] pb-3">
                          <div className="flex items-center gap-2 font-bold tracking-widest text-xs uppercase text-[#1a1a1a]">
                            <PhoneIncoming className="h-4 w-4 text-[#b45309]" />
                            <span>NOWA WIADOMOŚĆ Z TELEFONU</span>
                          </div>
                          <span className="text-[10px] uppercase tracking-wider text-[#8c857d]">
                            Przejęte przez asystenta
                          </span>
                        </div>

                        <div className="mt-3.5 space-y-2 text-xs">
                          <div>
                            <span className="text-[#8c857d]">Od: </span>
                            <span className="font-semibold text-[#1a1a1a]">
                              {msg.actionMeta.data.caller}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#8c857d]">Temat: </span>
                            <span className="font-semibold text-[#1a1a1a]">
                              {msg.actionMeta.data.subject}
                            </span>
                          </div>
                          <div className="pt-1">
                            <span className="text-[#8c857d]">Podsumowanie: </span>
                            <p className="mt-0.5 text-sm leading-relaxed text-[#1a1a1a]">
                              {msg.actionMeta.data.summary}
                            </p>
                          </div>
                          {msg.actionMeta.data.actionTask && (
                            <div className="mt-3 rounded-xl border border-[#e8e4df] bg-[#f7f5f2] p-3 text-xs text-[#1a1a1a]">
                              <span className="font-bold text-[10px] uppercase tracking-wider text-[#8c857d] block mb-1">
                                Zadanie do wykonania:
                              </span>
                              <span className="font-medium">{msg.actionMeta.data.actionTask}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Timestamp */}
                <div className="px-2 text-[10px] tracking-wider uppercase text-[#8c857d]">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            );
          })}

          {/* Thinking Indicator */}
          {isThinking && (
            <div className="flex items-start">
              <div className="flex items-center gap-1.5 rounded-2xl border border-[#e8e4df] bg-white px-5 py-3 shadow-xs">
                <span className="h-2 w-2 rounded-full bg-[#8c857d] animate-bounce [animation-delay:-0.3s]" />
                <span className="h-2 w-2 rounded-full bg-[#8c857d] animate-bounce [animation-delay:-0.15s]" />
                <span className="h-2 w-2 rounded-full bg-[#8c857d] animate-bounce" />
              </div>
            </div>
          )}
        </div>

        {/* Quick Suggestion Pills */}
        <div className="pt-4 pb-2">
          <div className="flex flex-wrap gap-2 justify-center">
            {QUICK_SUGGESTIONS.map((item, idx) => (
              <button
                key={idx}
                id={`quick-prompt-${idx}`}
                onClick={() => onQuickPrompt(item.prompt)}
                className="text-[10px] uppercase tracking-widest px-4 py-2 border border-[#e8e4df] rounded-full hover:bg-white bg-[#fdfcfb] transition-all text-[#5a5651] active:scale-95 shadow-2xs font-semibold"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div ref={bottomRef} />
      </div>
    </div>
  );
};
