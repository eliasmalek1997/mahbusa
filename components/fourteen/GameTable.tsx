"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Action, Card, FourteenState, FOURTEEN_RULES as R, MeldGroup } from "@/lib/fourteen/types";
import { cardLabel, handValue, isJoker, sortByRank, sortBySuit } from "@/lib/fourteen/cards";
import { arrangeGroup, meldPoints, tryAdd } from "@/lib/fourteen/melds";
import { applyAction, canUseDiscard, discardBlockReason } from "@/lib/fourteen/engine";
import { botStep } from "@/lib/fourteen/bot";
import { groupCards, moveCard, orderHand, shiftCard } from "@/lib/fourteen/handOrder";
import PlayingCard, { CardTag } from "./PlayingCard";
import MeldView from "./MeldView";
import PlayerStrip from "./PlayerStrip";
import RulesSheet, { RulesTab } from "./RulesSheet";
import RoundSummary from "./RoundSummary";
import ChatSheet from "./ChatSheet";
import {
  ArrowLeftIcon,
  BulbIcon,
  ChatIcon,
  CheckIcon,
  ChevronLeft,
  ChevronRight,
  GroupIcon,
  HelpIcon,
  HistoryIcon,
  LockIcon,
  ShareIcon,
  UndoIcon,
} from "./Icons";

interface Props {
  state: FourteenState;
  mySeat: number | null; // null = spectator
  onAction: (a: Action) => void;
  error: string | null;
  onClearError: () => void;
  /** Where to remember this player's card arrangement (e.g. room code + seat). */
  storageKey?: string;
  shareUrl?: string;
  /** Send a chat message to the table (players only). */
  onChat?: (text: string) => void;
  /** Extra content under the header (e.g. "claim your seat" for spectators). */
  banner?: React.ReactNode;
}

type SortMode = "suit" | "rank" | "mine";
type Tone = "info" | "ok" | "warn" | "turn";
type Flash = { id: number; kind: "alert" | "chat"; text: string; who?: string };
type Hint = { text: string; pile?: "deck" | "discard"; meldId?: number };

export default function GameTable({ state, mySeat, onAction, error, onClearError, storageKey, shareUrl, banner, onChat }: Props) {
  const [selected, setSelected] = useState<number[]>([]);
  const [staged, setStaged] = useState<MeldGroup[]>([]);
  const [sort, setSort] = useState<SortMode>("suit");
  const [order, setOrder] = useState<number[]>([]); // the player's own card order ("mine")
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; active: boolean } | null>(null);
  const [jokerHigh, setJokerHigh] = useState(true);
  const [choiceMeld, setChoiceMeld] = useState<number | null>(null); // a meld where the card could be added OR swapped
  const [hint, setHint] = useState<Hint | null>(null);
  const [rulesTab, setRulesTab] = useState<RulesTab | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [summaryHidden, setSummaryHidden] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [flashes, setFlashes] = useState<Flash[]>([]);
  const flashId = useRef(0);
  const flash = (f: Omit<Flash, "id">) => {
    const id = ++flashId.current;
    setFlashes((list) => [...list.slice(-2), { ...f, id }]);
    setTimeout(() => setFlashes((list) => list.filter((x) => x.id !== id)), f.kind === "alert" ? 5000 : 4000);
  };

  const inRound = state.phase === "draw" || state.phase === "play";
  const isMyTurn = mySeat !== null && inRound && state.current === mySeat;
  const myHand = useMemo(() => (mySeat !== null ? state.hands[mySeat] : []), [state.hands, mySeat]);
  const opened = mySeat !== null && state.opened[mySeat];
  const currentName = state.seats[state.current]?.name.replace(" 🤖", "") ?? "";

  // Drop selections/staging that no longer match the hand (after a refresh, undo, or new turn).
  const handKey = myHand.map((c) => c.id).join(",");
  useEffect(() => {
    const ids = new Set(myHand.map((c) => c.id));
    setSelected((s) => s.filter((id) => ids.has(id)));
    setStaged((g) => (g.every((grp) => grp.cardIds.every((id) => ids.has(id))) && isMyTurn ? g : []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey, isMyTurn]);

  // A hint is only good for the moment it was given.
  useEffect(() => setHint(null), [state.phase, state.current, state.melds.length, handKey]);
  useEffect(() => setChoiceMeld(null), [selected]);
  useEffect(() => setSummaryHidden(false), [state.round, state.phase]);

  // A little buzz when it becomes your turn (phones that support it).
  const wasMyTurn = useRef(isMyTurn);
  useEffect(() => {
    if (isMyTurn && !wasMyTurn.current) navigator.vibrate?.(40);
    wasMyTurn.current = isMyTurn;
  }, [isMyTurn]);

  // Errors and notices fade on their own.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(onClearError, 4500);
    return () => clearTimeout(t);
  }, [error, onClearError]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(t);
  }, [notice]);

  // ── Tell everyone when a player is close to going out ──────────────────────
  const counts = state.hands.map((h) => h.length).join(",");
  const prevCounts = useRef<{ round: number; counts: number[] } | null>(null);
  useEffect(() => {
    const now = state.hands.map((h) => h.length);
    const prev = prevCounts.current;
    prevCounts.current = { round: state.round, counts: now };
    if (!prev || prev.round !== state.round || !inRound) return; // nothing to compare with yet
    now.forEach((n, i) => {
      if (i === mySeat || n === 0) return;
      const was = prev.counts[i];
      const crossedLow = was > R.lowCards && n <= R.lowCards;
      const lastOne = was > 1 && n === 1;
      if (!crossedLow && !lastOne) return;
      const who = state.seats[i].name.replace(" 🤖", "");
      flash({ kind: "alert", text: `${who} has ${n} card${n === 1 ? "" : "s"} left!` });
      navigator.vibrate?.([60, 40, 60]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts, state.round]);

  // ── Chat: unread count, and a bubble for new messages ──────────────────────
  const chat = useMemo(() => state.chat ?? [], [state.chat]);
  const chatEnabled = !!onChat && state.seats.filter((x) => x.kind === "human").length > 1;
  const lastChatId = chat[chat.length - 1]?.id ?? 0;
  const seenKey = storageKey ? `fourteen_chat_seen_${storageKey}` : null;
  const [seenChatId, setSeenChatId] = useState<number | null>(null);
  useEffect(() => {
    // First visit: everything already there counts as read.
    const stored = seenKey ? Number(localStorage.getItem(seenKey) ?? NaN) : NaN;
    setSeenChatId(Number.isNaN(stored) ? lastChatId : stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seenKey]);
  useEffect(() => {
    if (!chatOpen || seenChatId === null || lastChatId <= seenChatId) return;
    setSeenChatId(lastChatId);
    if (seenKey) localStorage.setItem(seenKey, String(lastChatId));
  }, [chatOpen, lastChatId, seenChatId, seenKey]);
  const unread = seenChatId === null ? 0 : chat.filter((m) => m.id > seenChatId && m.seat !== mySeat).length;
  const bubbled = useRef<number | null>(null);
  useEffect(() => {
    if (bubbled.current === null) {
      bubbled.current = lastChatId; // don't replay old messages on load
      return;
    }
    const fresh = chat.filter((m) => m.id > bubbled.current! && m.seat !== mySeat);
    bubbled.current = lastChatId;
    if (chatOpen || !chatEnabled) return;
    for (const m of fresh.slice(-2)) {
      flash({ kind: "chat", text: m.text, who: state.seats[m.seat]?.name ?? "Player" });
    }
    if (fresh.length) navigator.vibrate?.(20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastChatId]);

  // ── Remember the arrangement across refreshes; a new round starts fresh ────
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

  // ── Hand order ─────────────────────────────────────────────────────────────
  const stagedIds = useMemo(() => new Set(staged.flatMap((g) => g.cardIds)), [staged]);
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
  const groupSelected = () => {
    applyMyOrder(groupCards(currentOrder(), selected));
    setNotice("Grouped together");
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

  // ── Selection & what it makes ──────────────────────────────────────────────
  const byId = useMemo(() => new Map(myHand.map((c) => [c.id, c])), [myHand]);
  const selCards = selected.map((id) => byId.get(id)).filter(Boolean) as Card[];
  const single = selCards.length === 1 ? selCards[0] : null;
  const arrangement = selCards.length >= 3 ? arrangeGroup(selCards, jokerHigh) : null;
  const hasJoker = selCards.some(isJoker);

  const stagedMelds = staged.map((g) => {
    const r = arrangeGroup(g.cardIds.map((id) => byId.get(id)!).filter(Boolean), g.jokerHigh ?? true);
    return r.ok ? r.value : null;
  });
  const stagedPoints = stagedMelds.reduce((s, m) => s + (m ? meldPoints(m) : 0), 0);
  const stagedCount = staged.reduce((n, g) => n + g.cardIds.length, 0);

  const discardTop = state.discard[state.discard.length - 1] ?? null;
  const shownJokers = state.shownJokers ?? [];
  const hiddenJokers = inRound ? myHand.filter((c) => isJoker(c) && !shownJokers.includes(c.id) && c.id !== state.turn.takenJoker) : [];
  const blockReason =
    single && isMyTurn && state.phase === "play" ? discardBlockReason(state, mySeat!, single.id) : null;
  const canTakeDiscard = useMemo(
    () => isMyTurn && state.phase === "draw" && !!discardTop && canUseDiscard(state, mySeat!),
    [isMyTurn, state, discardTop, mySeat]
  );
  const takenCard =
    isMyTurn && state.turn.takenDiscard != null ? myHand.find((c) => c.id === state.turn.takenDiscard) : undefined;
  const takenJokerCard =
    isMyTurn && state.turn.takenJoker != null ? myHand.find((c) => c.id === state.turn.takenJoker) : undefined;
  const obligation = takenCard ?? takenJokerCard;
  const firstTurn = state.phase === "play" && state.turn.drawnCard == null && state.discard.length === 0;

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
  const anyTarget = state.melds.some((m) => meldMode(m.id));

  // ── Actions ────────────────────────────────────────────────────────────────
  const toggle = (id: number) => {
    setHint(null);
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };
  const send = (a: Action) => {
    onClearError();
    setHint(null);
    onAction(a);
  };
  const doMeld = () => {
    if (!arrangement?.ok) return;
    const group: MeldGroup = { cardIds: selected, jokerHigh };
    if (opened) send({ type: "meld", groups: [group] });
    else setStaged((g) => [...g, group]);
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
  const swapJoker = (meldId: number) => {
    if (selected.length !== 1) return;
    send({ type: "swapJoker", meldId, cardId: selected[0] });
    setSelected([]);
  };
  const tapMeld = (id: number) => {
    const mode = meldMode(id);
    if (mode === "both") setChoiceMeld(id);
    else if (mode === "swap") swapJoker(id);
    else if (mode === "add") addToMeld(id);
  };
  const undo = () => {
    setStaged([]);
    setSelected([]);
    send({ type: "undo" });
  };
  const share = async () => {
    if (!shareUrl) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Play 14 with me", url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setNotice("Invite link copied");
    } catch {
      /* cancelled */
    }
  };

  // 💡 Ask the computer player what it would do, and point at it.
  const showHint = () => {
    if (!isMyTurn || mySeat === null) return;
    const a = botStep(state, mySeat);
    const label = (id: number) => cardLabel(byId.get(id)!);
    setChoiceMeld(null);
    switch (a.type) {
      case "draw":
        setSelected([]);
        setHint(
          a.from === "discard"
            ? { text: `Take the ${cardLabel(discardTop!)} — you can meld it right away.`, pile: "discard" }
            : {
                text: discardTop
                  ? `Draw from the deck — the ${cardLabel(discardTop)} doesn't fit your hand yet.`
                  : "Draw from the deck.",
                pile: "deck",
              }
        );
        return;
      case "meld": {
        if (!opened) {
          setStaged(a.groups);
          setSelected([]);
          const pts = a.groups.reduce((s, g) => {
            const r = arrangeGroup(g.cardIds.map((id) => byId.get(id)!), g.jokerHigh ?? true);
            return s + (r.ok ? meldPoints(r.value) : 0);
          }, 0);
          setHint({ text: `These melds open your hand with ${pts} points — tap Lay down.` });
        } else {
          setSelected(a.groups[0].cardIds);
          setHint({ text: "These cards make a meld — tap Meld." });
        }
        return;
      }
      case "add": {
        setSelected([a.cardId]);
        const m = state.melds.find((x) => x.id === a.meldId)!;
        const owner = m.owner === mySeat ? "your" : `${state.seats[m.owner].name.replace(" 🤖", "")}'s`;
        setHint({ text: `Add the ${label(a.cardId)} to ${owner} ${m.kind} — tap the glowing meld.`, meldId: a.meldId });
        return;
      }
      case "swapJoker":
        setSelected([a.cardId]);
        setHint({ text: `Swap your ${label(a.cardId)} for the joker — tap the purple meld.`, meldId: a.meldId });
        return;
      case "showJoker":
        setHint({ text: "Show your joker first — then it only costs 5 points if you get caught with it, not 25." });
        return;
      case "discard":
        setSelected([a.cardId]);
        setHint({
          text: !opened
            ? `You can't make ${R.openingMinimum} points yet. Discard the ${label(a.cardId)} — it's the least useful.`
            : `Nothing else to play. Discard the ${label(a.cardId)}.`,
        });
        return;
    }
  };

  // ── What to tell the player right now ──────────────────────────────────────
  const guidance: { tone: Tone; text: React.ReactNode; help?: RulesTab } = (() => {
    if (mySeat === null) return { tone: "info", text: "You're watching this game." };
    if (!inRound) return { tone: "info", text: "Round over." };
    if (!isMyTurn)
      return { tone: "info", text: "Arrange your hand while you wait — drag cards, or select some and tap Group." };
    if (hint) return { tone: "turn", text: <>💡 {hint.text}</> };
    if (state.phase === "draw")
      return {
        tone: "turn",
        text: discardTop ? (
          canTakeDiscard ? (
            <>Draw from the deck, or take the <b>{cardLabel(discardTop)}</b> — you can meld it now.</>
          ) : (
            <>Draw from the deck. (The {cardLabel(discardTop)} can only be taken if you can meld it right away.)</>
          )
        ) : (
          "Draw a card from the deck."
        ),
        help: "turn",
      };
    if (choiceMeld !== null && single) return { tone: "turn", text: <>Add the {cardLabel(single)} to that meld, or swap it for the joker?</> };
    if (obligation)
      return {
        tone: "warn",
        text: (
          <>
            You took the <b>{cardLabel(obligation)}</b> — meld it {opened || isJoker(obligation) ? "or add it to the table " : ""}
            before you discard.
          </>
        ),
        help: "turn",
      };
    if (selCards.length >= 3) {
      if (arrangement?.ok) {
        const kind = arrangement.value.kind === "set" ? "Set" : "Run";
        return {
          tone: "ok",
          text: (
            <>
              ✓ {kind} worth <b>{meldPoints(arrangement.value)}</b> — {opened ? "tap Meld." : "tap Add to opening."}
            </>
          ),
        };
      }
      return { tone: "warn", text: <>✗ {arrangement?.error}</>, help: "melds" };
    }
    if (selCards.length === 2) return { tone: "info", text: "Pick at least 3 cards to make a meld.", help: "melds" };
    if (single && blockReason)
      return {
        tone: "warn",
        text: (
          <>
            🔒 {blockReason} {opened ? "Tap the glowing meld to add it." : "Keep it — you can add it once you've opened."}
          </>
        ),
        help: "turn",
      };
    if (single) {
      if (anyTarget)
        return {
          tone: "turn",
          text: <>Tap a glowing meld to play the {cardLabel(single)} there — or discard it to end your turn.</>,
        };
      return { tone: "turn", text: <>Discard the {cardLabel(single)} to end your turn — or pick more cards to meld.</> };
    }
    if (staged.length > 0 && !opened) {
      if (stagedCount >= myHand.length)
        return { tone: "warn", text: "You must keep one card to discard — take a meld back with Clear.", help: "turn" };
      if (stagedPoints >= R.openingMinimum)
        return { tone: "ok", text: <>✓ {stagedPoints} points — enough to open! Tap <b>Lay down</b>, or add more melds first.</> };
      return {
        tone: "turn",
        text: <><b>{R.openingMinimum - stagedPoints}</b> more points to open — select another meld, or Clear to rethink.</>,
        help: "melds",
      };
    }
    if (firstTurn)
      return { tone: "turn", text: "You start with 15 cards — no draw this time. Meld if you can, then discard one card.", help: "turn" };
    if (!opened)
      return {
        tone: "turn",
        text: <>Select cards to build melds worth <b>{R.openingMinimum}+</b> to open — or pick one card to discard.</>,
        help: "melds",
      };
    return { tone: "turn", text: "Select cards to meld or add to the table, then discard one card.", help: "melds" };
  })();

  const steps: { label: string; sub?: string; state: "done" | "now" | "next" }[] =
    state.phase === "draw"
      ? [
          { label: "Draw", state: "now" },
          { label: "Meld", sub: "optional", state: "next" },
          { label: "Discard", state: "next" },
        ]
      : [
          { label: "Draw", state: "done" },
          { label: "Meld", sub: "optional", state: selected.length === 1 ? "done" : "now" },
          { label: "Discard", state: selected.length === 1 ? "now" : "next" },
        ];

  const tagFor = (c: Card): CardTag | undefined => {
    if (inRound && shownJokers.includes(c.id)) return { text: "SHOWN", tone: "shown" };
    if (!isMyTurn) return undefined;
    if (obligation && c.id === obligation.id) return { text: "USE", tone: "must" };
    if (state.phase === "play" && c.id === state.turn.drawnCard) return { text: "NEW", tone: "new" };
    return undefined;
  };

  const meldsByOwner = state.seats
    .map((_, i) => (mySeat === null ? i : (mySeat + i) % state.seats.length))
    .map((i) => ({ owner: i, melds: state.melds.filter((m) => m.owner === i) }))
    .filter((g) => g.melds.length > 0);

  const lastLog = state.log[state.log.length - 1];
  const showSummary = !!state.result && (state.phase === "roundOver" || state.phase === "matchOver") && !summaryHidden;
  const toneClass: Record<Tone, string> = {
    info: "text-stone-400",
    ok: "text-emerald-300",
    warn: "text-rose-300",
    turn: "text-amber-200",
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-stone-950">
      {/* Header */}
      <header className="shrink-0 w-full max-w-3xl mx-auto flex items-center gap-1 px-2 h-11">
        <Link href="/14" aria-label="Leave the table" className="p-2 text-stone-400 hover:text-white rounded-lg">
          <ArrowLeftIcon />
        </Link>
        <span className="font-black text-lg tracking-tight text-stone-100">14</span>
        <span className="ml-2 text-[11px] text-stone-500">
          Round {state.round} · game to {state.targetScore} · low score wins
        </span>
        <div className="ml-auto flex">
          {chatEnabled && (
            <button
              onClick={() => setChatOpen(true)}
              aria-label={unread ? `Chat, ${unread} unread` : "Chat"}
              className="relative p-2 text-stone-400 hover:text-white rounded-lg"
            >
              <ChatIcon />
              {unread > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </button>
          )}
          {shareUrl && (
            <button onClick={share} aria-label="Invite people" className="p-2 text-stone-400 hover:text-white rounded-lg">
              <ShareIcon />
            </button>
          )}
          <button onClick={() => setRulesTab("turn")} aria-label="How to play" className="p-2 text-stone-400 hover:text-white rounded-lg">
            <HelpIcon />
          </button>
        </div>
      </header>

      {/* Alerts and chat bubbles */}
      {flashes.length > 0 && (
        <div className="fixed top-12 inset-x-0 z-30 flex flex-col items-center gap-1.5 px-3 pointer-events-none" aria-live="polite">
          {flashes.map((f) =>
            f.kind === "alert" ? (
              <div
                key={f.id}
                className="pointer-events-auto animate-fade-in rounded-2xl bg-rose-600 text-white px-4 py-2 text-sm font-bold shadow-lg shadow-black/40"
              >
                ⚠️ {f.text}
              </div>
            ) : (
              <button
                key={f.id}
                onClick={() => setChatOpen(true)}
                className="pointer-events-auto animate-fade-in max-w-sm rounded-2xl bg-stone-800 border border-white/10 text-left px-3.5 py-2 text-sm shadow-lg shadow-black/40"
              >
                <span className="font-semibold text-amber-300">{f.who}</span>{" "}
                <span className="text-stone-100">{f.text}</span>
              </button>
            )
          )}
        </div>
      )}

      {/* Players + last move */}
      <div className="shrink-0 w-full max-w-3xl mx-auto px-2 space-y-1.5">
        <PlayerStrip state={state} mySeat={mySeat} />
        {lastLog && (
          <button
            onClick={() => setShowLog((v) => !v)}
            className="w-full flex items-center gap-1.5 text-left text-[12px] text-stone-400 hover:text-stone-200 px-1"
            aria-expanded={showLog}
          >
            <HistoryIcon className="w-3.5 h-3.5 shrink-0" />
            <span key={lastLog} className="truncate animate-fade-in">
              {lastLog}
            </span>
          </button>
        )}
        {showLog && (
          <div className="rounded-xl border border-white/10 bg-stone-900 p-2.5 text-[12px] text-stone-400 space-y-0.5 max-h-40 overflow-y-auto">
            {state.log
              .slice(-12)
              .reverse()
              .map((l, i) => (
                <div key={i} className={i === 0 ? "text-stone-200" : ""}>
                  {l}
                </div>
              ))}
          </div>
        )}
        {banner}
      </div>

      {/* Table */}
      <main className="flex-1 min-h-0 overflow-y-auto w-full max-w-3xl mx-auto px-2 pt-2 pb-3">
        <section className="min-h-full rounded-2xl bg-gradient-to-b from-emerald-900/50 to-emerald-950/40 border border-emerald-800/40 p-3 space-y-3">
          {/* Piles */}
          <div className="flex items-start justify-center gap-5">
            <PileButton
              label="Deck"
              count={state.stock.length}
              active={isMyTurn && state.phase === "draw"}
              spotlight={hint?.pile === "deck"}
              onClick={() => send({ type: "draw", from: "stock" })}
            >
              <PlayingCard card={null} size="md" />
            </PileButton>
            <PileButton
              label="Discard"
              count={state.discard.length}
              active={canTakeDiscard}
              spotlight={hint?.pile === "discard"}
              onClick={() => send({ type: "draw", from: "discard" })}
            >
              {discardTop ? (
                <PlayingCard card={discardTop} size="md" />
              ) : (
                <div className="w-[3.4rem] h-[4.75rem] sm:w-16 sm:h-[5.6rem] rounded-lg border-2 border-dashed border-white/15" />
              )}
            </PileButton>
          </div>

          {/* Melds, grouped by who laid them */}
          {meldsByOwner.length === 0 ? (
            <p className="text-center text-xs text-emerald-100/40 py-3">
              No melds yet — a player&apos;s first melds must add up to {R.openingMinimum}+ points.
            </p>
          ) : (
            meldsByOwner.map(({ owner, melds }) => (
              <div key={owner} className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-100/50">
                  {owner === mySeat ? "Your melds" : `${state.seats[owner].name.replace(" 🤖", "")}'s melds`}
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {melds.map((m) => {
                    const mode = meldMode(m.id);
                    return (
                      <MeldView
                        key={m.id}
                        meld={m}
                        mode={mode}
                        spotlight={hint?.meldId === m.id}
                        onClick={mode ? () => tapMeld(m.id) : undefined}
                      />
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </section>
      </main>

      {/* Bottom tray */}
      <div className="shrink-0 w-full bg-stone-900 border-t border-white/10 rounded-t-3xl shadow-[0_-10px_30px_rgba(0,0,0,0.45)]">
        <div className="relative max-w-3xl mx-auto px-2.5 pt-2.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] space-y-2">
          {/* Toasts */}
          {(error || notice) && (
            <div className="absolute left-3 right-3 -top-12 z-20 flex justify-center pointer-events-none">
              <div
                role="status"
                className={`pointer-events-auto max-w-md rounded-xl px-3 py-2 text-sm shadow-lg animate-fade-in ${
                  error ? "bg-rose-900 text-rose-100 border border-rose-700" : "bg-stone-800 text-stone-100 border border-white/10"
                }`}
                onClick={onClearError}
              >
                {error ?? notice}
              </div>
            </div>
          )}

          {mySeat === null ? (
            <p className="text-center text-sm text-stone-400 py-3">You&apos;re watching this game.</p>
          ) : !inRound ? (
            <div className="flex items-center justify-between gap-2 py-1">
              <span className="text-sm text-stone-300">Round over.</span>
              <button onClick={() => setSummaryHidden(false)} className="px-4 py-2.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-sm">
                Show results
              </button>
            </div>
          ) : (
            <>
              {/* Turn header: steps, or who we're waiting for */}
              <div className="flex items-center gap-2 min-h-7">
                {isMyTurn ? (
                  <>
                    <span className="text-[12px] font-black uppercase tracking-wider text-amber-400 shrink-0">Your turn</span>
                    <ol className="flex items-center gap-1 min-w-0">
                      {steps.map((s, i) => (
                        <li key={s.label} className="flex items-center gap-1">
                          {i > 0 && <span className="w-2 h-px bg-white/20" />}
                          <span
                            className={`flex items-center gap-1 rounded-full pl-1 pr-2 py-0.5 text-[11px] font-semibold ${
                              s.state === "now"
                                ? "bg-amber-400 text-stone-950"
                                : s.state === "done"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-white/5 text-stone-500"
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${
                                s.state === "now" ? "bg-stone-950/20" : s.state === "done" ? "" : "bg-white/10"
                              }`}
                            >
                              {s.state === "done" ? <CheckIcon className="w-3 h-3" /> : i + 1}
                            </span>
                            {s.label}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <span className="flex items-center gap-2 text-[13px] text-stone-300">
                    <span className="flex gap-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-stone-400 animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-stone-400 animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-stone-400 animate-bounce" />
                    </span>
                    <b>{currentName}</b> is playing…
                  </span>
                )}
                {opened && (
                  <span className="ml-auto shrink-0 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold px-2 py-0.5">
                    ✓ Opened
                  </span>
                )}
              </div>

              {/* Guidance */}
              <div className="flex items-start gap-2 rounded-xl bg-black/30 px-3 py-2 min-h-[2.6rem]">
                <p className={`flex-1 text-[13.5px] leading-snug ${toneClass[guidance.tone]}`}>{guidance.text}</p>
                {guidance.help && (
                  <button
                    onClick={() => setRulesTab(guidance.help!)}
                    aria-label="Explain this rule"
                    className="shrink-0 -my-1 -mr-1.5 p-1.5 text-stone-500 hover:text-stone-200"
                  >
                    <HelpIcon className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Add-or-swap chooser */}
              {choiceMeld !== null && single && (
                <div className="flex gap-2">
                  <button onClick={() => addToMeld(choiceMeld)} className="flex-1 py-2.5 rounded-xl bg-amber-400 text-stone-950 font-bold text-sm">
                    + Add the {cardLabel(single)}
                  </button>
                  <button onClick={() => swapJoker(choiceMeld)} className="flex-1 py-2.5 rounded-xl bg-fuchsia-600 text-white font-bold text-sm">
                    ⇄ Swap for the joker
                  </button>
                </div>
              )}

              {/* Opening melds being put together */}
              {staged.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-2 space-y-2">
                  <OpeningMeter points={stagedPoints} />
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 flex gap-2 overflow-x-auto">
                      {staged.map((g, i) => (
                        <div key={i} className="flex shrink-0">
                          {g.cardIds.map((id, j) => (
                            <PlayingCard key={id} card={byId.get(id) ?? null} size="sm" className={j ? "-ml-5" : ""} />
                          ))}
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={() => setStaged([])}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white/5 text-stone-300 text-xs font-semibold"
                    >
                      Clear
                    </button>
                  </div>
                  <button
                    disabled={stagedPoints < R.openingMinimum || stagedCount >= myHand.length}
                    onClick={layDown}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-white/5 disabled:text-stone-500 text-stone-950 font-extrabold text-sm transition"
                  >
                    {stagedCount >= myHand.length
                      ? "Keep one card back to discard"
                      : stagedPoints >= R.openingMinimum
                      ? `Lay down ${stagedPoints} points & open`
                      : `${R.openingMinimum - stagedPoints} more points needed to open`}
                  </button>
                </div>
              )}

              {/* A hidden joker costs 25 — offer to show it */}
              {hiddenJokers.length > 0 && (
                <div className="flex items-center gap-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 pl-3 pr-1.5 py-1.5">
                  <span className="text-fuchsia-300 text-lg leading-none">★</span>
                  <p className="flex-1 text-[12.5px] leading-snug text-fuchsia-100">
                    Show your joker — then it costs <b>5</b> instead of <b>25</b>{" "}if you&apos;re caught with it.
                  </p>
                  <button
                    onClick={() => send({ type: "showJoker", cardId: hiddenJokers[0].id })}
                    className="shrink-0 px-3 py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-[13px] font-bold"
                  >
                    Show joker
                  </button>
                </div>
              )}

              {/* Hand */}
              <div className="grid grid-cols-8 sm:grid-cols-10 gap-x-1 gap-y-2 pt-2.5" aria-label="Your hand">
                {visibleHand.map((c) => (
                  <div
                    key={c.id}
                    data-card-id={c.id}
                    role="button"
                    aria-pressed={selected.includes(c.id)}
                    aria-label={cardLabel(c)}
                    style={{ touchAction: "none" }}
                    className={`cursor-pointer transition-transform ${
                      draggingId === c.id ? "relative z-10 scale-110 -rotate-3 drop-shadow-2xl" : ""
                    }`}
                    onPointerDown={(e) => onCardDown(e, c.id)}
                    onPointerMove={onCardMove}
                    onPointerUp={onCardUp}
                    onPointerCancel={onCardUp}
                  >
                    <PlayingCard card={c} size="fluid" selected={selected.includes(c.id)} tag={tagFor(c)} />
                  </div>
                ))}
              </div>

              {/* Arrange toolbar */}
              <div className="flex items-center gap-1.5 text-[11px]">
                <div className="flex rounded-lg bg-black/30 p-0.5" role="group" aria-label="Sort your hand">
                  {(
                    [
                      ["suit", "♠♥ Suit"],
                      ["rank", "A–K Rank"],
                      ["mine", "✋ Mine"],
                    ] as [SortMode, string][]
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      onClick={() => (m !== "mine" ? setSort(m) : order.length ? setSort("mine") : applyMyOrder(currentOrder()))}
                      className={`px-2 py-1 rounded-md font-semibold transition ${
                        sort === m ? "bg-stone-700 text-white" : "text-stone-400 hover:text-stone-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {selected.length === 1 && (
                  <div className="flex items-center gap-0.5">
                    <button onClick={() => nudge(-1)} aria-label="Move card left" className="p-1.5 rounded-md bg-white/5 text-stone-200">
                      <ChevronLeft />
                    </button>
                    <button onClick={() => nudge(1)} aria-label="Move card right" className="p-1.5 rounded-md bg-white/5 text-stone-200">
                      <ChevronRight />
                    </button>
                  </div>
                )}
                {selected.length >= 2 && (
                  <button
                    onClick={groupSelected}
                    className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 text-stone-200 font-semibold"
                    title="Put the selected cards next to each other"
                  >
                    <GroupIcon /> Group
                  </button>
                )}
                {hasJoker && (
                  <button
                    onClick={() => setJokerHigh((v) => !v)}
                    className="px-2 py-1 rounded-md bg-fuchsia-900/60 text-fuchsia-200 font-semibold"
                    title="Where a joker goes when it could extend a run at either end"
                  >
                    ★ at {jokerHigh ? "top" : "bottom"}
                  </button>
                )}
                <span className="ml-auto text-stone-500 tabular-nums" title="Points you'd score if the round ended now">
                  {handValue(myHand, shownJokers)} pts in hand
                </span>
              </div>

              {/* Actions */}
              {isMyTurn && state.phase === "draw" && (
                <div className="flex gap-2">
                  <button
                    onClick={() => send({ type: "draw", from: "stock" })}
                    className="flex-[3] h-12 rounded-2xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold active:scale-[0.98] transition"
                  >
                    Draw from deck
                  </button>
                  {discardTop && (
                    <button
                      disabled={!canTakeDiscard}
                      onClick={() => send({ type: "draw", from: "discard" })}
                      className="flex-[2] h-12 rounded-2xl bg-white/10 hover:bg-white/15 disabled:bg-white/[0.03] disabled:text-stone-500 text-stone-100 font-bold flex flex-col items-center justify-center leading-tight transition"
                    >
                      <span className="flex items-center gap-1 text-sm">
                        {!canTakeDiscard && <LockIcon className="w-3.5 h-3.5" />}
                        Take {cardLabel(discardTop)}
                      </span>
                      {!canTakeDiscard && <span className="text-[10px] font-normal">can&apos;t meld it yet</span>}
                    </button>
                  )}
                  <IconButton label="Hint" onClick={showHint}>
                    <BulbIcon />
                  </IconButton>
                </div>
              )}

              {isMyTurn && state.phase === "play" && (
                <div className="flex gap-2">
                  <IconButton label="Undo" onClick={undo}>
                    <UndoIcon />
                  </IconButton>
                  <button
                    disabled={!arrangement?.ok}
                    onClick={doMeld}
                    className="flex-1 h-12 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:bg-white/[0.06] disabled:text-stone-500 text-stone-950 font-extrabold text-[15px] whitespace-nowrap active:scale-[0.98] transition"
                  >
                    {opened ? "Meld" : "Add to opening"}
                  </button>
                  <button
                    disabled={selected.length !== 1 || !!obligation || !!blockReason}
                    onClick={doDiscard}
                    className="flex-1 h-12 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:bg-white/[0.06] disabled:text-stone-500 text-white font-extrabold text-[15px] whitespace-nowrap active:scale-[0.98] transition"
                  >
                    {blockReason ? (
                      <span className="inline-flex items-center gap-1">
                        <LockIcon className="w-3.5 h-3.5" /> Fits table
                      </span>
                    ) : single && !obligation ? (
                      `Discard ${cardLabel(single)}`
                    ) : (
                      "Discard"
                    )}
                  </button>
                  <IconButton label="Hint" onClick={showHint}>
                    <BulbIcon />
                  </IconButton>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {showSummary && (
        <RoundSummary state={state} mySeat={mySeat} onAction={send} onHide={() => setSummaryHidden(true)} />
      )}
      {chatOpen && chatEnabled && (
        <ChatSheet state={state} mySeat={mySeat} onSend={onChat!} onClose={() => setChatOpen(false)} />
      )}
      {rulesTab && <RulesSheet initialTab={rulesTab} targetScore={state.targetScore} onClose={() => setRulesTab(null)} />}
    </div>
  );
}

function PileButton({
  label,
  count,
  active,
  spotlight,
  onClick,
  children,
}: {
  label: string;
  count: number;
  active: boolean;
  spotlight?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        disabled={!active}
        onClick={onClick}
        aria-label={active ? `Take from the ${label.toLowerCase()}` : label}
        className={`relative rounded-lg transition ${
          spotlight
            ? "ring-[3px] ring-sky-400 animate-pulse"
            : active
            ? "ring-[3px] ring-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.45)] cursor-pointer"
            : "cursor-default"
        }`}
      >
        {children}
        <span className="absolute -bottom-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-stone-950 border border-white/15 text-[10px] font-bold text-stone-300 flex items-center justify-center">
          {count}
        </span>
      </button>
      <span className={`text-[11px] ${active ? "text-amber-300 font-semibold" : "text-emerald-100/50"}`}>{label}</span>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="shrink-0 w-12 h-12 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] text-stone-200 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
    >
      {children}
      <span className="text-[9px] font-semibold text-stone-400 leading-none">{label}</span>
    </button>
  );
}

function OpeningMeter({ points }: { points: number }) {
  const pct = Math.min(100, (points / R.openingMinimum) * 100);
  const done = points >= R.openingMinimum;
  return (
    <div className="flex items-center gap-2 text-[11px]" title={`Your first melds must add up to ${R.openingMinimum} points`}>
      <span className="font-semibold uppercase tracking-wider text-amber-300/80">Opening</span>
      <span className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <span
          className={`block h-full rounded-full transition-all duration-300 ${done ? "bg-emerald-400" : "bg-amber-400"}`}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className={`tabular-nums font-bold ${done ? "text-emerald-300" : "text-stone-300"}`}>
        {points}/{R.openingMinimum}
      </span>
    </div>
  );
}
