"use client";
import { Card } from "@/lib/fourteen/types";
import { SUIT_SYMBOL, isJoker, isRed, rankLabel } from "@/lib/fourteen/cards";

/**
 * A playing card with classic corner indices (so it stays readable when cards
 * overlap in a meld) and a large centre pip on the bigger sizes.
 *  - xs: tiny, for round summaries and rule examples
 *  - sm: table melds (overlapped)
 *  - md: deck / discard pile
 *  - fluid: fills its container's width (the hand grid)
 */
type Size = "xs" | "sm" | "md" | "fluid";

const SIZES: Record<Size, string> = {
  xs: "w-[1.6rem] h-[2.25rem] text-[10px] rounded-[4px]",
  sm: "w-9 h-[3.15rem] text-[12px] rounded-md",
  md: "w-[3.4rem] h-[4.75rem] sm:w-16 sm:h-[5.6rem] text-[15px] sm:text-lg rounded-lg",
  fluid: "w-full aspect-[5/7] text-[clamp(12px,3.7vw,19px)] rounded-[0.45rem]",
};

export type CardTag = { text: string; tone: "new" | "must" | "shown" };

interface Props {
  card: Card | null; // null = face down
  size?: Size;
  selected?: boolean;
  onClick?: () => void;
  /** A joker standing in for this rank/suit. */
  as?: { rank: number; suit: string | null };
  tag?: CardTag;
  className?: string;
  title?: string;
}

const suitOf = (s: string | null | undefined) => (s && s !== "J" ? SUIT_SYMBOL[s as keyof typeof SUIT_SYMBOL] : "");

export default function PlayingCard({ card, size = "md", selected, onClick, as, tag, className = "", title }: Props) {
  const big = size === "md" || size === "fluid";
  const base = `${SIZES[size]} relative shrink-0 select-none border shadow-sm transition-transform duration-150`;
  const lift = selected
    ? "-translate-y-[14%] ring-[3px] ring-amber-400 shadow-lg shadow-amber-500/40 border-amber-300"
    : "";
  const clickable = onClick ? "cursor-pointer active:scale-95" : "";

  if (!card) {
    return (
      <div
        className={`${base} ${className} bg-gradient-to-br from-indigo-700 to-indigo-950 border-indigo-300/40`}
        title={title}
        onClick={onClick}
      >
        <div className="absolute inset-[7%] rounded-[inherit] border border-indigo-200/30 bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(199,210,254,0.14)_3px,rgba(199,210,254,0.14)_6px)]" />
      </div>
    );
  }

  const tagEl = tag && (
    <span
      className={`absolute -top-2 left-1/2 -translate-x-1/2 z-10 px-1 rounded text-[9px] leading-[14px] font-extrabold tracking-wide shadow ${
        tag.tone === "new" ? "bg-emerald-500 text-white" : tag.tone === "shown" ? "bg-fuchsia-600 text-white" : "bg-amber-400 text-stone-900"
      }`}
    >
      {tag.text}
    </span>
  );

  if (isJoker(card)) {
    return (
      <div
        className={`${base} ${lift} ${clickable} ${className} bg-[#fdfbf6] border-stone-300 text-fuchsia-700`}
        onClick={onClick}
        title={title ?? "Joker"}
      >
        {tagEl}
        <div className="absolute top-[5%] left-[9%] flex flex-col items-center leading-none font-black">
          <span>★</span>
          {size !== "xs" && <span className="text-[0.55em] mt-[1px] tracking-tight">JKR</span>}
        </div>
        {big && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-[12%]">
            <span className="text-[1.7em] leading-none">★</span>
          </div>
        )}
        {as && (
          <span className="absolute bottom-[3%] right-[4%] bg-fuchsia-700 text-white rounded px-[3px] text-[0.62em] leading-tight font-bold">
            {rankLabel(as.rank)}
            {suitOf(as.suit)}
          </span>
        )}
      </div>
    );
  }

  const red = isRed(card.suit);
  const sym = suitOf(card.suit);
  return (
    <div
      className={`${base} ${lift} ${clickable} ${className} bg-[#fdfbf6] border-stone-300 ${
        red ? "text-red-600" : "text-stone-900"
      }`}
      onClick={onClick}
      title={title}
    >
      {tagEl}
      <div className="absolute top-[5%] left-[9%] flex flex-col items-center leading-none font-extrabold">
        <span className={rankLabel(card.rank) === "10" ? "tracking-[-0.08em]" : ""}>{rankLabel(card.rank)}</span>
        <span className="text-[0.85em] mt-[1px]">{sym}</span>
      </div>
      {big && (
        <div className="absolute inset-0 flex items-center justify-center pt-[18%] pl-[18%]">
          <span className="text-[1.75em] leading-none">{sym}</span>
        </div>
      )}
    </div>
  );
}
