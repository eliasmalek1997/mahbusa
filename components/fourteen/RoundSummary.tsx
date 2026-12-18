"use client";
import { Action, FourteenState } from "@/lib/fourteen/types";
import { isJoker } from "@/lib/fourteen/cards";
import PlayingCard from "./PlayingCard";

interface Props {
  state: FourteenState;
  mySeat: number | null;
  onAction: (a: Action) => void;
  onHide: () => void;
}

/** End-of-round / end-of-match results, shown as a sheet over the table. */
export default function RoundSummary({ state, mySeat, onAction, onHide }: Props) {
  const res = state.result;
  if (!res) return null;
  const over = state.phase === "matchOver";
  const name = (i: number) => (i === mySeat ? "You" : state.seats[i].name);
  const winners = state.matchWinners;

  let title: string;
  if (over) title = winners.length > 1 ? "It's a tie!" : `${name(winners[0])} ${winners[0] === mySeat ? "win" : "wins"} the match!`;
  else if (res.winner === null) title = "Nobody could go out";
  else title = `${name(res.winner)} went out!`;

  // Rank by total score (lowest first) so the standings read top to bottom.
  const rows = state.seats.map((_, i) => i).sort((a, b) => state.scores[a] - state.scores[b]);

  return (
    <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center">
      <div
        role="dialog"
        aria-label="Round results"
        className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto bg-stone-900 border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl"
      >
        <div className="text-center space-y-1">
          <div className="text-4xl">{over ? "🏆" : res.winner === mySeat ? "🎉" : "🃏"}</div>
          <h2 className="text-xl font-extrabold text-stone-100">{title}</h2>
          <p className="text-xs text-stone-400">
            {over ? `Final scores · ${state.round} rounds` : `Round ${state.round} · first to ${state.targetScore} ends the match`}
          </p>
        </div>

        <div className="space-y-2">
          {rows.map((i, place) => {
            const pts = res.roundPoints[i];
            const pct = Math.max(0, Math.min(100, (state.scores[i] / state.targetScore) * 100));
            return (
              <div key={i} className="rounded-xl bg-black/30 p-3">
                <div className="flex items-center gap-2">
                  <span className="w-5 text-center text-xs font-bold text-stone-500">{place + 1}</span>
                  <span className="font-semibold text-stone-100 truncate">
                    {name(i)} {res.winner === i && <span className="text-emerald-400">✓</span>}
                  </span>
                  <span className={`ml-auto tabular-nums text-sm font-semibold ${pts < 0 ? "text-emerald-400" : "text-rose-300"}`}>
                    {pts > 0 ? "+" : ""}
                    {pts}
                  </span>
                  <span className="tabular-nums text-lg font-extrabold text-stone-100 w-12 text-right">{state.scores[i]}</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden" title={`${state.scores[i]} of ${state.targetScore}`}>
                  <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500" style={{ width: `${pct}%` }} />
                </div>
                {res.hands[i].length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 mt-2">
                    {res.hands[i].map((c) => (
                      <PlayingCard key={c.id} card={c} size="xs" />
                    ))}
                    {res.hands[i]
                      .filter(isJoker)
                      .map((c) =>
                        (res.shownJokers ?? []).includes(c.id) ? (
                          <span key={`j${c.id}`} className="ml-1 text-[10px] text-fuchsia-300">★ shown · 5</span>
                        ) : (
                          <span key={`j${c.id}`} className="ml-1 text-[10px] text-rose-300">★ hidden · 25</span>
                        )
                      )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 pt-1">
          {mySeat !== null &&
            (over ? (
              <button
                onClick={() => onAction({ type: "newMatch" })}
                className="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-base active:scale-[0.98] transition"
              >
                Play a new match
              </button>
            ) : (
              <>
                <button
                  onClick={() => onAction({ type: "nextRound" })}
                  className="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-base active:scale-[0.98] transition"
                >
                  Deal next round
                </button>
                <button
                  onClick={() => onAction({ type: "endMatch" })}
                  className="w-full py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 text-stone-300 text-sm font-semibold"
                >
                  End the match here
                </button>
              </>
            ))}
          <button onClick={onHide} className="text-xs text-stone-500 hover:text-stone-300 py-1">
            Look at the table
          </button>
        </div>
      </div>
    </div>
  );
}
