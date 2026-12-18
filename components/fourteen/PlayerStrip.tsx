"use client";
import { FourteenState, FOURTEEN_RULES as R } from "@/lib/fourteen/types";

interface Props {
  state: FourteenState;
  mySeat: number | null;
}

/** One compact chip per player: who's playing, cards left, score, and whether they've opened. */
export default function PlayerStrip({ state, mySeat }: Props) {
  const inRound = state.phase === "draw" || state.phase === "play";
  const n = state.seats.length;
  // Show the seats starting after me, so the order matches turn order around the table.
  const order = Array.from({ length: n }, (_, k) => (mySeat === null ? k : (mySeat + 1 + k) % n));

  return (
    <div className={`grid gap-1.5 ${n <= 2 ? "grid-cols-2" : n === 3 ? "grid-cols-3" : "grid-cols-4"}`}>
      {order.map((i) => {
        const seat = state.seats[i];
        const active = inRound && state.current === i;
        const me = i === mySeat;
        const bot = seat.kind === "bot";
        const count = state.hands[i].length;
        const low = inRound && count <= R.lowCards;
        const shownJokers = state.hands[i].filter((c) => (state.shownJokers ?? []).includes(c.id)).length;
        return (
          <div
            key={i}
            className={`relative rounded-xl border px-2 py-1.5 min-w-0 transition ${
              active ? "border-amber-400 bg-amber-400/10 shadow-[0_0_0_1px_rgba(251,191,36,0.4)]" : "border-white/10 bg-white/[0.03]"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                  me ? "bg-amber-500 text-stone-950" : bot ? "bg-sky-900 text-sky-200" : "bg-stone-700 text-stone-200"
                }`}
              >
                {bot ? "🤖" : seat.name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <span className="truncate text-[13px] font-semibold text-stone-100">
                {me ? "You" : seat.name.replace(" 🤖", "")}
              </span>
              <span className="ml-auto pl-1 tabular-nums font-bold text-stone-100 text-sm" title="Score (lower is better)">
                {state.scores[i]}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-stone-400">
              <span
                className={`flex items-center gap-0.5 ${
                  low ? "rounded-full bg-rose-600 text-white font-bold px-1.5 -ml-0.5 animate-pulse" : ""
                }`}
                title={low ? `Only ${count} card${count === 1 ? "" : "s"} left!` : "Cards in hand"}
              >
                <span className="inline-block w-2 h-3 rounded-[2px] bg-indigo-600 border border-indigo-300/40" />
                {count}
              </span>
              {shownJokers > 0 && (
                <span className="text-fuchsia-300 font-bold" title="Has shown a joker (counts 5, not 25)">
                  ★{shownJokers > 1 ? `×${shownJokers}` : ""}
                </span>
              )}
              {state.opened[i] ? (
                <span className="text-emerald-400">✓ opened</span>
              ) : (
                <span title={`Needs ${R.openingMinimum} points to open`}>needs {R.openingMinimum}</span>
              )}
              {active && (
                <span className="ml-auto flex gap-0.5" aria-label="Playing now">
                  <span className="w-1 h-1 rounded-full bg-amber-400 animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1 h-1 rounded-full bg-amber-400 animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1 h-1 rounded-full bg-amber-400 animate-bounce" />
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
