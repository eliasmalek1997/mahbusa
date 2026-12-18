"use client";
import { useEffect, useRef, useState } from "react";
import { FourteenState } from "@/lib/fourteen/types";
import { CloseIcon, SendIcon } from "./Icons";

interface Props {
  state: FourteenState;
  mySeat: number | null;
  onSend: (text: string) => void;
  onClose: () => void;
}

const QUICK = ["Yalla! 🏃", "Nice one 👏", "😂", "Ouf 😩", "Good game 🤝"];

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Table chat for everyone seated at the game. */
export default function ChatSheet({ state, mySeat, onSend, onClose }: Props) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const chat = state.chat ?? [];

  // Keep the newest message in view.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.length]);

  const send = (t: string) => {
    if (!t.trim()) return;
    onSend(t);
    setText("");
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Table chat"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md h-[75dvh] sm:h-[34rem] flex flex-col bg-stone-900 border border-white/10 rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        <div className="flex items-center px-5 pt-4 pb-2">
          <h2 className="text-lg font-extrabold text-stone-100">Table chat</h2>
          <button onClick={onClose} aria-label="Close chat" className="ml-auto p-1.5 -mr-1.5 text-stone-400 hover:text-white">
            <CloseIcon />
          </button>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-2 space-y-2">
          {chat.length === 0 && (
            <p className="text-center text-sm text-stone-500 pt-8">No messages yet — say hi to the table 👋</p>
          )}
          {chat.map((m, i) => {
            const mine = m.seat === mySeat;
            const sameAsPrev = chat[i - 1]?.seat === m.seat;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                {!mine && !sameAsPrev && (
                  <span className="text-[11px] text-stone-500 px-1 mb-0.5">{state.seats[m.seat]?.name ?? "Player"}</span>
                )}
                <div
                  title={time(m.at)}
                  className={`max-w-[80%] rounded-2xl px-3 py-1.5 text-[14px] leading-snug break-words ${
                    mine ? "bg-amber-500 text-stone-950 rounded-br-md" : "bg-stone-800 text-stone-100 rounded-bl-md"
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2 border-t border-white/10">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {QUICK.map((q) => (
              <button
                key={q}
                onClick={() => send(q)}
                className="shrink-0 rounded-full bg-white/[0.06] hover:bg-white/10 px-3 py-1.5 text-[13px] text-stone-200"
              >
                {q}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={200}
              placeholder="Message the table…"
              aria-label="Message"
              enterKeyHint="send"
              className="flex-1 min-w-0 bg-stone-800 border border-white/10 rounded-xl px-3.5 py-2.5 text-[15px] text-stone-100 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={!text.trim()}
              aria-label="Send"
              className="shrink-0 w-11 rounded-xl bg-amber-500 disabled:bg-white/5 disabled:text-stone-600 text-stone-950 flex items-center justify-center"
            >
              <SendIcon />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
