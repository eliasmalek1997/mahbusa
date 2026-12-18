"use client";
import { useState } from "react";
import { FourteenState } from "@/lib/fourteen/types";
import { canStart } from "@/lib/fourteen/engine";

interface Props {
  state: FourteenState;
  mySeat: number | null;
  shareUrl: string;
  roomCode: string;
  onSetSeat: (seat: number, kind: "bot" | "open") => void;
  onStart: () => void;
}

export default function Lobby({ state, mySeat, shareUrl, roomCode, onSetSeat, onStart }: Props) {
  const [copied, setCopied] = useState(false);
  const isHost = mySeat === 0;
  const ready = canStart(state);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className="w-full max-w-sm mx-auto space-y-5 px-4">
      <div className="text-center space-y-1">
        <h2 className="text-2xl font-bold">Waiting for players</h2>
        <p className="text-stone-400 text-sm">
          Match to {state.targetScore} · {state.seats.length} players
        </p>
      </div>

      <div className="bg-stone-900 border border-white/10 rounded-2xl p-4 space-y-2">
        {state.seats.map((seat, i) => (
          <div key={i} className="flex items-center justify-between rounded-xl bg-stone-950/60 px-3 py-2.5">
            <div className="text-sm">
              {seat.kind === "open" ? (
                <span className="text-stone-500">Seat {i + 1} — open</span>
              ) : (
                <span className="font-semibold">
                  {seat.name}
                  {i === 0 && <span className="text-stone-500 font-normal"> · host</span>}
                  {mySeat === i && <span className="text-amber-400 text-xs"> (you)</span>}
                </span>
              )}
            </div>
            {isHost && i > 0 && (
              seat.kind === "open" ? (
                <button onClick={() => onSetSeat(i, "bot")} className="text-xs px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200">
                  + Computer
                </button>
              ) : (
                <button onClick={() => onSetSeat(i, "open")} className="text-xs px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400">
                  Remove
                </button>
              )
            )}
          </div>
        ))}
      </div>

      {state.seats.some((s) => s.kind === "open") && (
        <div className="bg-stone-900/60 border border-white/10 rounded-2xl p-4 space-y-2">
          <p className="text-xs text-stone-400">
            Share this link with family &amp; friends — room <b className="text-stone-200 tracking-widest">{roomCode}</b>
          </p>
          <div className="flex gap-2">
            <input
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-stone-800 rounded-lg px-3 py-2 text-xs text-stone-300"
            />
            <button onClick={copy} className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-sm font-semibold">
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {isHost ? (
        <button
          disabled={!ready}
          onClick={onStart}
          className="w-full py-3.5 bg-amber-700 hover:bg-amber-600 disabled:opacity-40 text-white font-bold rounded-xl shadow-lg transition active:scale-95"
        >
          {ready ? "Start game" : "Fill every seat to start"}
        </button>
      ) : (
        <p className="text-center text-stone-400 text-sm">Waiting for the host to start…</p>
      )}
    </div>
  );
}
