"use client";
import { Meld } from "@/lib/fourteen/types";
import { isJoker, rankLabel } from "@/lib/fourteen/cards";
import { meldPoints } from "@/lib/fourteen/melds";
import PlayingCard from "./PlayingCard";

interface Props {
  meld: Meld;
  ownerName: string;
  /** Highlight as a valid drop target for the selected card. */
  droppable?: boolean;
  onClick?: () => void;
}

export default function MeldView({ meld, ownerName, droppable, onClick }: Props) {
  const label =
    meld.kind === "set"
      ? `Set of ${rankLabel(meld.rank!)}s`
      : `Run ${rankLabel(meld.cards[0].rank)}–${rankLabel(meld.cards[meld.cards.length - 1].rank)}`;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`flex flex-col items-start gap-1 rounded-xl border px-2 py-1.5 text-left transition
        ${droppable ? "border-amber-400 bg-amber-400/10 ring-2 ring-amber-400/60 animate-pulse cursor-pointer" : "border-white/10 bg-stone-900/70"}
        ${onClick ? "" : "cursor-default"}`}
    >
      <div className="flex">
        {meld.cards.map((mc, i) => (
          <PlayingCard
            key={mc.card.id}
            card={mc.card}
            size="sm"
            as={isJoker(mc.card) ? { rank: mc.rank, suit: mc.suit ?? meld.suit ?? null } : undefined}
            className={i > 0 ? "-ml-3" : ""}
          />
        ))}
      </div>
      <div className="text-[10px] text-stone-400 leading-none">
        {ownerName} · {label} · {meldPoints(meld)}
      </div>
    </button>
  );
}
