"use client";
import { Card } from "@/lib/fourteen/types";
import { SUIT_SYMBOL, isJoker, isRed, rankLabel } from "@/lib/fourteen/cards";

type Size = "xs" | "sm" | "md";

const SIZES: Record<Size, string> = {
  xs: "w-7 h-10 text-[11px] rounded-[5px]",
  sm: "w-9 h-[3.25rem] text-sm rounded-md",
  md: "w-[3.1rem] h-[4.4rem] sm:w-14 sm:h-20 text-base sm:text-lg rounded-lg",
};

interface Props {
  card: Card | null; // null = face down
  size?: Size;
  selected?: boolean;
  dim?: boolean;
  onClick?: () => void;
  /** Show this rank/suit instead of the card's own (a joker standing in for something). */
  as?: { rank: number; suit: string | null };
  className?: string;
  title?: string;
}

export default function PlayingCard({ card, size = "md", selected, dim, onClick, as, className = "", title }: Props) {
  const base = `${SIZES[size]} relative shrink-0 select-none border shadow-sm transition-transform duration-100`;
  const interactive = onClick ? "cursor-pointer active:scale-95" : "";
  const lift = selected ? "-translate-y-2.5 ring-2 ring-amber-400 shadow-lg shadow-amber-500/30" : "";
  const dimmed = dim ? "opacity-40" : "";

  if (!card) {
    return (
      <div
        className={`${base} ${className} bg-gradient-to-br from-indigo-800 to-indigo-950 border-indigo-300/30`}
        title={title}
        onClick={onClick}
      >
        <div className="absolute inset-1 rounded-[inherit] border border-indigo-300/30 bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(165,180,252,0.12)_3px,rgba(165,180,252,0.12)_6px)]" />
      </div>
    );
  }

  if (isJoker(card)) {
    return (
      <div
        className={`${base} ${interactive} ${lift} ${dimmed} ${className} bg-stone-50 border-stone-300 flex flex-col items-center justify-center text-fuchsia-700`}
        onClick={onClick}
        title={title ?? "Joker"}
      >
        <span className="leading-none text-[1.15em]">★</span>
        {size !== "xs" && <span className="text-[0.5em] font-bold tracking-wider mt-0.5">JOKER</span>}
        {as && (
          <span className="absolute -bottom-1 -right-1 bg-fuchsia-700 text-white rounded px-1 text-[0.55em] leading-tight">
            {rankLabel(as.rank)}
            {as.suit ? SUIT_SYMBOL[as.suit as keyof typeof SUIT_SYMBOL] : ""}
          </span>
        )}
      </div>
    );
  }

  const red = isRed(card.suit);
  return (
    <div
      className={`${base} ${interactive} ${lift} ${dimmed} ${className} bg-stone-50 border-stone-300 ${
        red ? "text-red-600" : "text-stone-900"
      } flex flex-col items-center justify-center font-bold`}
      onClick={onClick}
      title={title}
    >
      <span className="leading-none">{rankLabel(as?.rank ?? card.rank)}</span>
      <span className="leading-none text-[1.15em]">{SUIT_SYMBOL[card.suit as keyof typeof SUIT_SYMBOL]}</span>
    </div>
  );
}
