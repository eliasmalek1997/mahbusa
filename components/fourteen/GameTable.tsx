"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Action, Card, FourteenState, FOURTEEN_RULES as R, MeldGroup } from "@/lib/fourteen/types";
import { cardLabel, handValue, isJoker, sortByRank, sortBySuit } from "@/lib/fourteen/cards";
import { arrangeGroup, meldPoints, tryAdd } from "@/lib/fourteen/melds";
import { applyAction, canUseDiscard } from "@/lib/fourteen/engine";
import { moveCard, orderHand, shiftCard } from "@/lib/fourteen/handOrder";
import PlayingCard from "./PlayingCard";
import MeldView from "./MeldView";

interface Props {
  state: FourteenState;
  mySeat: number | null; // null = spectator
  onAction: (a: Action) => void;
  error: string | null;
  onClearError: () => void;
  /** Where to remember this player's card arrangement (e.g. room code + seat). */
  storageKey?: string;
}

type SortMode = "suit" | "rank" | "mine";

export default function GameTable({ state, mySeat, onAction, error, onClearError, storageKey }: Props) {
  const [selected, setSelected] = useState<number[]>([]);
  const [staged, setStaged] = useState<MeldGroup[]>([]);
  const [sort, setSort] = useState<SortMode>("suit");
  const [order, setOrder] = useState<number[]>([]); // the player's own card order ("mine")
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; active: boolean } | null>(null);
  const [jokerHigh, setJokerHigh] = useState(true);
  const [choiceMeld, setChoiceMeld] = useState<number | null>(null); // a meld where the card could be added OR swapped

  const inRound = state.phase === "draw" || state.phase === "play";
  const isMyTurn = mySeat !== null && inRound && state.current === mySeat;
  const myHand = mySeat !== null ? state.hands[mySeat] : [];
  const opened = mySeat !== null && state.opened[mySeat];

  // Drop selections/staging that no longer match the hand (after a refresh, undo, or new turn).
  const handKey = myHand.map((c) => c.id).join(",");
  useEffect(() => {
    const ids = new Set(myHand.map((c) => c.id));
    setSelected((s) => s.filter((id) => ids.has(id)));
    setStaged((g) => (g.every((grp) => grp.cardIds.every((id) => ids.has(id))) && isMyTurn ? g : []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey, isMyTurn]);

  // Remember the arrangement across refreshes; a new round starts fresh (cards have new ids).
  const storeKey = storageKey ? `fourteen_hand_${storageKey}` : null;
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (!storeKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null");
      if (saved) {
        if (saved.sort === "suit" || saved.sort === "rank") setSort(saved.sort);
        if (saved.round === state.round && saved.sort === "mine" && Array.isArray(saved.order)) {
          setOrder(saved.order);
          setSort("mine");
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
    setHydrated(true); // saving only starts once the saved arrangement has been applied
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey]);
  useEffect(() => {
    if (!storeKey || !hydrated) return;
    try {
      localStorage.setItem(storeKey, JSON.stringify({ round: state.round, sort, order }));
    } catch {
      /* storage unavailable */
    }
  }, [storeKey, hydrated, state.round, sort, order]);
  const lastRound = useRef(state.round);
  useEffect(() => {
    if (lastRound.current !== state.round) {
      lastRound.current = state.round;
      setOrder([]);
      setSort((m) => (m === "mine" ? "suit" : m));
    }
  }, [state.round]);

  const stagedIds = useMemo(() => new Set(staged.flatMap((g) => g.cardIds)), [staged]);
  // The whole hand in the order currently shown (staged cards included so positions are stable).
  const arrangedHand = useMemo(
    () => (sort === "suit" ? sortBySuit(myHand) : sort === "rank" ? sortByRank(myHand) : orderHand(myHand, order)),
    [myHand, sort, order]
  );
  const visibleHand = useMemo(() => arrangedHand.filter((c) => !stagedIds.has(c.id)), [arrangedHand, stagedIds]);

  const currentOrder = () => arrangedHand.map((c) => c.id);
  const applyMyOrder = (next: number[]) => {
    setOrder(next);
    setSort("mine");
  };
  const nudge = (dir: -1 | 1) => {
    if (selected.length !== 1) return;
    applyMyOrder(shiftCard(currentOrder(), visibleHand.map((c) => c.id), selected[0], dir));
  };

  // Drag a card to a new spot (pointer events, so it works with a finger as well as a mouse).
  const onCardDown = (e: React.PointerEvent, id: number) => {
    drag.current = { id, x: e.clientX, y: e.clientY, active: false };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* not all browsers allow capture */
    }
  };
  const onCardMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.active = true;
      setDraggingId(d.id);
    }
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-card-id]") as HTMLElement | null;
    const target = el ? Number(el.dataset.cardId) : NaN;
    if (!Number.isNaN(target) && target !== d.id) applyMyOrder(moveCard(currentOrder(), d.id, target));
  };
  const onCardUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.active) setDraggingId(null);
    else if (e.type === "pointerup") toggle(d.id); // a tap, not a drag
  };

  const byId = useMemo(() => new Map(myHand.map((c) => [c.id, c])), [myHand]);
  const selCards = selected.map((id) => byId.get(id)).filter(Boolean) as Card[];
  const arrangement = selCards.length >= 3 ? arrangeGroup(selCards, jokerHigh) : null;
  const hasJoker = selCards.some(isJoker);

  const stagedMelds = staged.map((g) => {
    const r = arrangeGroup(g.cardIds.map((id) => byId.get(id)!).filter(Boolean), g.jokerHigh ?? true);
    return r.ok ? r.value : null;
  });
  const stagedPoints = stagedMelds.reduce((s, m) => s + (m ? meldPoints(m) : 0), 0);
  const stagedCount = staged.reduce((n, g) => n + g.cardIds.length, 0);

  const discardTop = state.discard[state.discard.length - 1] ?? null;
  const canTakeDiscard = useMemo(
    () => isMyTurn && state.phase === "draw" && !!discardTop && canUseDiscard(state, mySeat!),
    [isMyTurn, state, discardTop, mySeat]
  );

  const takenJokerCard =
    isMyTurn && state.turn.takenJoker != null ? myHand.find((c) => c.id === state.turn.takenJoker) : undefined;
  const takenCard =
    isMyTurn && state.turn.takenDiscard !== null ? myHand.find((c) => c.id === state.turn.takenDiscard) : undefined;

  const toggle = (id: number) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const send = (a: Action) => {
    onClearError();
    onAction(a);
  };

  // ── actions ────────────────────────────────────────────────────────────────

  const doMeld = () => {
    if (!arrangement?.ok) return;
    const group: MeldGroup = { cardIds: selected, jokerHigh };
    if (opened) {
      send({ type: "meld", groups: [group] });
    } else {
      setStaged((g) => [...g, group]);
    }
    setSelected([]);
  };
  const layDown = () => {
    send({ type: "meld", groups: staged });
    setStaged([]);
  };
  const doDiscard = () => {
    if (selected.length !== 1) return;
    send({ type: "discard", cardId: selected[0] });
    setSelected([]);
    setStaged([]);
  };
  const addToMeld = (meldId: number) => {
    if (selected.length !== 1) return;
    send({ type: "add", meldId, cardId: selected[0], jokerHigh });
    setSelected([]);
  };
  const undo = () => {
    setStaged([]);
    setSelected([]);
    send({ type: "undo" });
  };

  const swapJoker = (meldId: number) => {
    if (selected.length !== 1) return;
    send({ type: "swapJoker", meldId, cardId: selected[0] });
    setSelected([]);
    setChoiceMeld(null);
  };

  const single = selCards.length === 1 ? selCards[0] : null;
  const canAddTo = (meldId: number) => {
    if (!single || !opened || !isMyTurn || state.phase !== "play" || myHand.length < 2) return false;
    const m = state.melds.find((x) => x.id === meldId);
    return !!m && tryAdd(m, single, jokerHigh).ok;
  };
  // Melds whose joker the selected card could replace (the engine also checks the joker can be used).
  const swapTargets = useMemo(() => {
    const out = new Set<number>();
    if (!single || !opened || !isMyTurn || state.phase !== "play") return out;
    for (const m of state.melds) {
      if (!m.cards.some((mc) => isJoker(mc.card))) continue;
      if (applyAction(state, mySeat!, { type: "swapJoker", meldId: m.id, cardId: single.id }).ok) out.add(m.id);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, single?.id, opened, isMyTurn]);
  const meldMode = (id: number): "add" | "swap" | "both" | undefined => {
    const add = canAddTo(id);
    const swap = swapTargets.has(id);
    return add && swap ? "both" : add ? "add" : swap ? "swap" : undefined;
  };
  const tapMeld = (id: number) => {
    const mode = meldMode(id);
    if (mode === "both") setChoiceMeld(id);
    else if (mode === "swap") swapJoker(id);
    else if (mode === "add") addToMeld(id);
  };
  useEffect(() => setChoiceMeld(null), [selected]);

  // ── status line ────────────────────────────────────────────────────────────

  let status: string;
  if (state.phase === "roundOver" || state.phase === "matchOver") status = "Round over";
  else if (mySeat === null) status = `${state.seats[state.current].name}'s turn`;
  else if (!isMyTurn) status = `${state.seats[state.current].name} is ${state.seats[state.current].kind === "bot" ? "thinking…" : "playing…"}`;
  else if (state.phase === "draw") status = "Your turn — draw from the deck or take the discard";
  else if (takenJokerCard) status = "Use the joker you took (meld it or add it), then discard";
  else if (takenCard) status = `Meld the ${cardLabel(takenCard)} you took, then discard`;
  else if (!opened) status = `Meld to open (${R.openingMinimum}+ points), or just discard`;
  else status = "Meld, add to melds, then discard to end your turn";

  const n = state.seats.length;

  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col gap-3 px-2 pb-6">
      {/* Scoreboard */}
      <div className={`grid gap-2 ${n === 2 ? "grid-cols-2" : n === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
        {state.seats.map((seat, i) => {
          const active = inRound && state.current === i;
          return (
            <div
              key={i}
              className={`rounded-xl border px-3 py-2 transition ${
                active ? "border-amber-400 bg-amber-400/10" : "border-white/10 bg-stone-900/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm truncate">
                  {seat.name}
                  {mySeat === i && <span className="text-amber-400 text-xs"> (you)</span>}
                </span>
                <span className="font-bold tabular-nums text-stone-100">{state.scores[i]}</span>
              </div>
              <div className="text-[11px] text-stone-400 flex gap-2 mt-0.5">
                <span>🂠 {state.hands[i].length}</span>
                <span>{state.opened[i] ? "✓ opened" : "not opened"}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-center text-[11px] text-stone-500 -mt-1">
        Round {state.round} · first to {state.targetScore} loses · lowest score wins
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-emerald-950/60 border border-emerald-900/60 p-3 space-y-3 shadow-inner">
        <div className="flex items-center justify-center gap-6">
          <div className="flex flex-col items-center gap-1">
            <button
              disabled={!(isMyTurn && state.phase === "draw")}
              onClick={() => send({ type: "draw", from: "stock" })}
              className={`rounded-lg ${isMyTurn && state.phase === "draw" ? "ring-2 ring-amber-400 animate-pulse cursor-pointer" : "cursor-default"}`}
            >
              <PlayingCard card={null} size="md" />
            </button>
            <span className="text-[11px] text-stone-400">Deck · {state.stock.length}</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <button
              disabled={!canTakeDiscard}
              onClick={() => send({ type: "draw", from: "discard" })}
              className={`rounded-lg ${canTakeDiscard ? "ring-2 ring-amber-400 animate-pulse cursor-pointer" : "cursor-default"}`}
              title={
                isMyTurn && state.phase === "draw" && !canTakeDiscard
                  ? "You can only take the discard if you can meld it right away"
                  : undefined
              }
            >
              {discardTop ? (
                <PlayingCard card={discardTop} size="md" />
              ) : (
                <div className="w-[3.1rem] h-[4.4rem] sm:w-14 sm:h-20 rounded-lg border border-dashed border-white/20" />
              )}
            </button>
            <span className="text-[11px] text-stone-400">Discard · {state.discard.length}</span>
          </div>
        </div>

        {state.melds.length > 0 ? (
          <div className="flex flex-wrap gap-2 justify-center">
            {state.melds.map((m) => (
              <MeldView
                key={m.id}
                meld={m}
                ownerName={state.seats[m.owner].name}
                mode={meldMode(m.id)}
                onClick={meldMode(m.id) ? () => tapMeld(m.id) : undefined}
              />
            ))}
          </div>
        ) : (
          <p className="text-center text-xs text-emerald-200/40 py-2">No melds on the table yet</p>
        )}
      </div>

      {/* Status */}
      <div
        className={`text-center text-sm font-medium rounded-lg py-2 px-3 ${
          isMyTurn ? "bg-amber-500/15 text-amber-300" : "bg-stone-900/60 text-stone-400"
        }`}
      >
        {status}
      </div>
      {error && (
        <div className="text-center text-sm text-red-300 bg-red-950/50 border border-red-900/50 rounded-lg py-2 px-3" onClick={onClearError}>
          {error}
        </div>
      )}

      {/* Round result */}
      {state.result && (state.phase === "roundOver" || state.phase === "matchOver") && (
        <RoundResult state={state} mySeat={mySeat} onAction={send} />
      )}

      {/* Hand */}
      {mySeat !== null && inRound && (
        <div className="space-y-2">
          {staged.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-2 space-y-2">
              <div className="flex flex-wrap gap-2">
                {staged.map((g, i) => (
                  <div key={i} className="flex">
                    {g.cardIds.map((id, j) => (
                      <PlayingCard key={id} card={byId.get(id) ?? null} size="sm" className={j ? "-ml-3" : ""} />
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={stagedPoints >= R.openingMinimum ? "text-emerald-400" : "text-amber-300"}>
                  {stagedPoints} / {R.openingMinimum} points to open
                </span>
                <div className="flex gap-2">
                  <button onClick={() => setStaged([])} className="px-3 py-1.5 rounded-lg bg-stone-800 text-stone-300">
                    Clear
                  </button>
                  <button
                    disabled={stagedPoints < R.openingMinimum || stagedCount >= myHand.length}
                    onClick={layDown}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 disabled:opacity-40 text-white font-semibold"
                  >
                    Lay down
                  </button>
                </div>
              </div>
              {stagedCount >= myHand.length && (
                <p className="text-[11px] text-red-300">Keep at least one card back to discard.</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 justify-center pt-3 min-h-[5.5rem]">
            {visibleHand.map((c) => (
              <div
                key={c.id}
                data-card-id={c.id}
                style={{ touchAction: "none" }}
                className={`cursor-pointer transition-transform ${draggingId === c.id ? "scale-110 z-10 opacity-70" : ""}`}
                onPointerDown={(e) => onCardDown(e, c.id)}
                onPointerMove={onCardMove}
                onPointerUp={onCardUp}
                onPointerCancel={onCardUp}
              >
                <PlayingCard card={c} selected={selected.includes(c.id)} dim={!isMyTurn} />
              </div>
            ))}
          </div>

          {isMyTurn && state.phase === "play" && (
            <div className="space-y-2">
              {selCards.length >= 3 && (
                <p className={`text-center text-xs ${arrangement?.ok ? "text-emerald-400" : "text-stone-500"}`}>
                  {arrangement?.ok
                    ? `${arrangement.value.kind === "set" ? "Set" : "Run"} · ${meldPoints(arrangement.value)} points`
                    : arrangement?.error}
                </p>
              )}
              <div className="flex flex-wrap gap-2 justify-center">
                <button
                  disabled={!arrangement?.ok}
                  onClick={doMeld}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white font-semibold text-sm"
                >
                  {opened ? "Meld" : "Stage meld"}
                </button>
                <button
                  disabled={
                    selected.length !== 1 ||
                    !!(takenCard && selected[0] === takenCard.id) ||
                    !!(takenJokerCard && selected[0] === takenJokerCard.id)
                  }
                  onClick={doDiscard}
                  className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 disabled:opacity-40 text-white font-semibold text-sm"
                >
                  Discard
                </button>
                <button onClick={undo} className="px-4 py-2 rounded-xl bg-stone-800 text-stone-200 text-sm">
                  Undo
                </button>
                {hasJoker && (
                  <button
                    onClick={() => setJokerHigh((v) => !v)}
                    className="px-3 py-2 rounded-xl bg-fuchsia-900/60 text-fuchsia-200 text-xs"
                    title="Where a joker goes when it could extend a run at either end"
                  >
                    Joker: {jokerHigh ? "high end" : "low end"}
                  </button>
                )}
              </div>
              {choiceMeld !== null && single && (
                <div className="flex flex-wrap gap-2 justify-center">
                  <button
                    onClick={() => addToMeld(choiceMeld)}
                    className="px-3 py-2 rounded-xl bg-amber-600 text-white text-sm font-semibold"
                  >
                    Add the {cardLabel(single)}
                  </button>
                  <button
                    onClick={() => swapJoker(choiceMeld)}
                    className="px-3 py-2 rounded-xl bg-fuchsia-700 text-white text-sm font-semibold"
                  >
                    Swap for the joker
                  </button>
                </div>
              )}
              {single && opened && state.melds.some((m) => meldMode(m.id)) && (
                <p className="text-center text-[11px] text-stone-500">
                  {[...swapTargets].length > 0 && state.melds.some((m) => meldMode(m.id) === "swap")
                    ? `Tap a glowing meld: yellow to add the ${cardLabel(single)}, purple to swap it for the joker.`
                    : `Tap a highlighted meld to add the ${cardLabel(single)} to it.`}
                </p>
              )}
            </div>
          )}

          <div className="flex justify-center gap-2 text-[11px] text-stone-500">
            <span>Sort:</span>
            {(["suit", "rank", "mine"] as SortMode[]).map((m) => (
              <button
                key={m}
                onClick={() => (m === "mine" ? applyMyOrder(currentOrder()) : setSort(m))}
                className={sort === m ? "text-amber-400 underline" : "hover:text-stone-300"}
              >
                {m}
              </button>
            ))}
            <span>· Hand: {handValue(myHand)} pts</span>
          </div>
          <div className="flex justify-center items-center gap-2 text-[11px] text-stone-500 min-h-[1.75rem]">
            {selected.length === 1 ? (
              <>
                <button
                  onClick={() => nudge(-1)}
                  aria-label="Move card left"
                  className="px-3 py-1 rounded-lg bg-stone-800 text-stone-200 text-sm"
                >
                  ◀
                </button>
                <span>move card</span>
                <button
                  onClick={() => nudge(1)}
                  aria-label="Move card right"
                  className="px-3 py-1 rounded-lg bg-stone-800 text-stone-200 text-sm"
                >
                  ▶
                </button>
              </>
            ) : (
              <span>Drag cards to arrange your hand</span>
            )}
          </div>
        </div>
      )}
      {mySeat === null && <p className="text-center text-xs text-stone-500">You're watching this game.</p>}

      {/* Log */}
      <div className="text-[11px] text-stone-500 space-y-0.5">
        {state.log.slice(-4).map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
    </div>
  );
}

function RoundResult({ state, mySeat, onAction }: { state: FourteenState; mySeat: number | null; onAction: (a: Action) => void }) {
  const res = state.result!;
  const over = state.phase === "matchOver";
  return (
    <div className="rounded-2xl border border-amber-500/30 bg-stone-900 p-4 space-y-3">
      <h3 className="font-bold text-lg text-center text-stone-100">
        {over
          ? state.matchWinners.length > 1
            ? "It's a tie!"
            : `${state.seats[state.matchWinners[0]].name} wins the match! 🏆`
          : res.winner === null
          ? "Nobody could go out"
          : `${state.seats[res.winner].name} went out!`}
      </h3>
      {res.bonus && <p className="text-center text-xs text-amber-300">Out in one go: −60, everyone else doubled</p>}
      <div className="space-y-2">
        {state.seats.map((seat, i) => (
          <div key={i} className="rounded-lg bg-stone-950/60 p-2">
            <div className="flex justify-between text-sm">
              <span className="font-semibold">
                {seat.name} {res.winner === i && "✓"}
              </span>
              <span className="tabular-nums">
                <span className={res.roundPoints[i] < 0 ? "text-emerald-400" : "text-rose-300"}>
                  {res.roundPoints[i] > 0 ? "+" : ""}
                  {res.roundPoints[i]}
                </span>{" "}
                → <b>{state.scores[i]}</b>
              </span>
            </div>
            {res.hands[i].length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {res.hands[i].map((c) => (
                  <PlayingCard key={c.id} card={c} size="xs" />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {mySeat !== null && (
        <div className="flex gap-2 justify-center">
          {over ? (
            <button onClick={() => onAction({ type: "newMatch" })} className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold">
              New match
            </button>
          ) : (
            <>
              <button onClick={() => onAction({ type: "nextRound" })} className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold">
                Next round
              </button>
              <button onClick={() => onAction({ type: "endMatch" })} className="px-4 py-2.5 rounded-xl bg-stone-800 text-stone-300 text-sm">
                End match here
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
