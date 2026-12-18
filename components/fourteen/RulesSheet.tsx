"use client";
import { useState } from "react";
import { Card } from "@/lib/fourteen/types";
import PlayingCard from "./PlayingCard";
import { CloseIcon } from "./Icons";

export type RulesTab = "turn" | "melds" | "scoring";

let fakeId = 5000;
const k = (rank: number, suit: Card["suit"]): Card => ({ id: fakeId++, rank, suit });

function Example({ cards, label, ok = true }: { cards: Card[]; label: string; ok?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex">
        {cards.map((c, i) => (
          <PlayingCard key={c.id} card={c} size="sm" className={i ? "-ml-4" : ""} />
        ))}
      </div>
      <span className={`text-xs ${ok ? "text-stone-300" : "text-rose-300"}`}>
        {ok ? "✓" : "✗"} {label}
      </span>
    </div>
  );
}

const EXAMPLES = {
  set: [k(7, "S"), k(7, "H"), k(7, "D")],
  set4: [k(9, "S"), k(9, "H"), k(9, "D"), k(9, "C")],
  run: [k(9, "H"), k(10, "H"), k(11, "H"), k(12, "H")],
  aceHigh: [k(12, "C"), k(13, "C"), k(1, "C")],
  joker: [k(5, "D"), k(0, "J"), k(7, "D")],
  badSet: [k(7, "S"), k(7, "S"), k(7, "D")],
  badRun: [k(13, "S"), k(1, "S"), k(2, "S")],
};

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="shrink-0 w-7 h-7 rounded-full bg-amber-500 text-stone-950 font-black flex items-center justify-center">
        {n}
      </span>
      <div>
        <p className="font-semibold text-stone-100">{title}</p>
        <p className="text-stone-400 text-[13px] leading-snug mt-0.5">{children}</p>
      </div>
    </div>
  );
}

export default function RulesSheet({
  onClose,
  initialTab = "turn",
  targetScore,
}: {
  onClose: () => void;
  initialTab?: RulesTab;
  targetScore?: number;
}) {
  const [tab, setTab] = useState<RulesTab>(initialTab);
  const tabs: { id: RulesTab; label: string }[] = [
    { id: "turn", label: "Your turn" },
    { id: "melds", label: "Melds" },
    { id: "scoring", label: "Scoring" },
  ];
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label="How to play 14"
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col bg-stone-900 border border-white/10 rounded-t-3xl sm:rounded-3xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-lg font-bold text-stone-100">How to play 14</h2>
          <button onClick={onClose} aria-label="Close rules" className="p-2 -mr-2 text-stone-400 hover:text-white">
            <CloseIcon />
          </button>
        </div>
        <div className="px-5">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/30">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`py-1.5 rounded-lg text-sm font-semibold transition ${
                  tab === t.id ? "bg-stone-700 text-white" : "text-stone-400 hover:text-stone-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4 text-sm text-stone-300">
          {tab === "turn" && (
            <>
              <p className="text-stone-400 text-[13px]">
                Get rid of your cards by laying them down in melds. Every turn has three steps:
              </p>
              <Step n={1} title="Draw one card">
                From the deck — or take the top card of the discard pile, but <b className="text-stone-200">only if you
                can meld it straight away</b>. (The first player of a round starts with 15 cards and skips this step.)
              </Step>
              <Step n={2} title="Meld (optional)">
                Lay down sets and runs. Your <b className="text-stone-200">first</b> meld must be worth{" "}
                <b className="text-stone-200">51+ points</b> in total — you can lay several melds at once to get there.
                After that you can also add cards to <i>anyone&apos;s</i> melds.
              </Step>
              <Step n={3} title="Discard one card">
                This ends your turn. You must always keep a card to discard — you go out by discarding your last card.
                You <b className="text-stone-200">can&apos;t throw away a card that fits a meld on the table</b> (like the
                4th card of a set of 3, or the next card of a run) — unless every card you could discard fits.
              </Step>
              <div className="rounded-xl bg-black/25 p-3 text-[13px] text-stone-400 space-y-1">
                <p>
                  <b className="text-stone-200">Stuck?</b>{" "}Tap 💡 for a suggestion, or ↶ Undo to take back this turn&apos;s
                  melds.
                </p>
                <p>
                  <b className="text-stone-200">Arrange your hand</b> by dragging cards, or select cards and tap Group.
                </p>
                <p>
                  <b className="text-stone-200">Got a joker?</b> Tap <b className="text-fuchsia-300">Show joker</b> — any
                  time, even on someone else&apos;s turn — so it only costs 5 points if you&apos;re caught with it.
                </p>
              </div>
            </>
          )}

          {tab === "melds" && (
            <>
              <div className="space-y-2.5">
                <p className="font-semibold text-stone-100">Set — 3 or 4 of a kind, all different suits</p>
                <Example cards={EXAMPLES.set} label="Set of 7s" />
                <Example cards={EXAMPLES.set4} label="Full set of 9s" />
                <Example cards={EXAMPLES.badSet} label="Two 7♠ — suits must differ" ok={false} />
              </div>
              <div className="space-y-2.5">
                <p className="font-semibold text-stone-100">Run — 3+ in a row, same suit</p>
                <Example cards={EXAMPLES.run} label="9 10 J Q of hearts" />
                <Example cards={EXAMPLES.aceHigh} label="Ace can be high (or low: A-2-3)" />
                <Example cards={EXAMPLES.badRun} label="No wrapping around K-A-2" ok={false} />
              </div>
              <div className="space-y-2.5">
                <p className="font-semibold text-stone-100">Joker ★ — stands in for any card</p>
                <Example cards={EXAMPLES.joker} label="Joker as the 6♦" />
                <p className="text-[13px] text-stone-400 leading-snug">
                  One joker per meld. Once you&apos;ve opened, you can <b className="text-fuchsia-300">swap</b> the real
                  card for a joker on the table — but you must use that joker in a meld right away.
                </p>
                <p className="text-[13px] text-stone-400 leading-snug">
                  Holding a joker? <b className="text-fuchsia-300">Show it</b> to the table and it only counts{" "}
                  <b className="text-stone-200">5</b>{" "}if you&apos;re caught with it when someone goes out. A hidden joker
                  counts <b className="text-rose-300">25</b>.
                </p>
              </div>
              <div>
                <p className="font-semibold text-stone-100 mb-1.5">Card points</p>
                <div className="flex flex-wrap gap-1.5 text-[12px]">
                  {[
                    ["A", "11"],
                    ["K Q J", "10"],
                    ["2–10", "face value"],
                    ["★ shown", "5"],
                    ["★ hidden", "25"],
                  ].map(([a, b]) => (
                    <span key={a} className="rounded-lg bg-black/30 px-2 py-1">
                      <b className="text-stone-100">{a}</b> = {b}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === "scoring" && (
            <>
              <p>
                <b className="text-stone-100">Lowest score wins.</b> When someone goes out, the round ends:
              </p>
              <ul className="space-y-2">
                <li className="flex gap-2">
                  <span className="shrink-0 font-bold text-emerald-400 w-10 text-right">−10</span>
                  <span>for the player who went out.</span>
                </li>
                <li className="flex gap-2">
                  <span className="shrink-0 font-bold text-rose-300 w-10 text-right">+</span>
                  <span>
                    everyone else scores the points of the cards left in their hand. A joker counts 25 — or just 5 if
                    they showed it.
                  </span>
                </li>
              </ul>
              <p className="text-stone-400 text-[13px]">
                The match ends when someone reaches {targetScore ?? "the target score"}. You can also end it early
                between rounds — whoever has the lowest score wins.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
