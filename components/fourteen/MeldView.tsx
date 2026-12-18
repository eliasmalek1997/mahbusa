"use client";
import { Meld } from "@/lib/fourteen/types";
import { isJoker, rankLabel } from "@/lib/fourteen/cards";
import { meldPoints } from "@/lib/fourteen/melds";
import PlayingCard from "./PlayingCard";

interface Props {
  meld: Meld;
  /** Highlight as a target for the selected card: add to it, swap for its joker, or either. */
  mode?: "add" | "swap" | "both";
  /** Pulse to point it out (hint). */
  spotlight?: boolean;
  onClick?: () => void;
}

export default function MeldView({ meld, mode, spotlight, onClick }: Props) {
  const label =
    meld.kind === "set"
      ? `${rankLabel(meld.rank!)}s`
      : `${rankLabel(meld.cards[0].rank)}–${rankLabel(meld.cards[meld.cards.length - 1].rank)}`;
  const ring =
    mode === "swap"
      ? "border-fuchsia-400 bg-fuchsia-500/15 ring-2 ring-fuchsia-400/70"
      : mode
      ? "border-amber-400 bg-amber-400/15 ring-2 ring-amber-400/70"
      : spotlight
      ? "border-sky-400 ring-2 ring-sky-400/70"
      : "border-white/10 bg-black/20";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={`${meld.kind === "set" ? "Set" : "Run"} ${label}${mode ? ", tap to play your card here" : ""}`}
      className={`relative flex flex-col items-start rounded-xl border px-1.5 pt-1.5 pb-1 text-left transition ${ring} ${
        mode || spotlight ? "animate-pulse cursor-pointer" : "cursor-default"
      }`}
    >
      <div className="flex">
        {meld.cards.map((mc, i) => (
          <PlayingCard
            key={mc.card.id}
            card={mc.card}
            size="sm"
            as={isJoker(mc.card) ? { rank: mc.rank, suit: mc.suit ?? meld.suit ?? null } : undefined}
            className={i > 0 ? "-ml-5" : ""}
          />
        ))}
      </div>
      <div className="mt-1 text-[10px] leading-none text-stone-400">
        {meld.kind === "set" ? "Set" : "Run"} {label} · <span className="text-stone-300">{meldPoints(meld)}</span>
      </div>
      {mode && (
        <span
          className={`absolute -top-2 -right-2 h-6 min-w-6 px-1 rounded-full text-[11px] font-black flex items-center justify-center shadow ${
            mode === "swap" ? "bg-fuchsia-500 text-white" : "bg-amber-400 text-stone-900"
          }`}
        >
          {mode === "add" ? "+" : mode === "swap" ? "⇄" : "+/⇄"}
        </span>
      )}
    </button>
  );
}
