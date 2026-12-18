import {
  Action,
  Card,
  ChatMessage,
  FOURTEEN_RULES as R,
  FourteenState,
  Meld,
  Result,
  RoundResult,
  Seat,
  TurnInfo,
} from "./types";
import { Rng, SUIT_SYMBOL, cardLabel, createDeck, handValue, isJoker, rankLabel, shuffle } from "./cards";
import { arrangeGroup, meldPoints, trySwapJoker, tryAdd } from "./melds";
import { solveMelds } from "./solver";

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const err = <T>(error: string): Result<T> => ({ ok: false, error });

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

function freshTurn(): TurnInfo {
  return {
    takenDiscard: null,
    takenJoker: null,
    drawnCard: null,
    addedToOthers: false,
    openedThisTurn: false,
    startHand: null,
    startMelds: null,
    startOpened: false,
    startNextMeldId: 1,
  };
}

function addLog(s: FourteenState, line: string) {
  s.log.push(line);
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}

// ─── Lobby ────────────────────────────────────────────────────────────────────

export function createLobby(
  hostName: string,
  clientId: string,
  seatCount: number,
  targetScore: number = R.targetScore
): FourteenState {
  const n = Math.max(R.minPlayers, Math.min(R.maxPlayers, seatCount));
  const seats: Seat[] = Array.from({ length: n }, (_, i) =>
    i === 0 ? { kind: "human", name: hostName, clientId } : { kind: "open", name: "" }
  );
  return {
    seats,
    phase: "lobby",
    round: 0,
    dealer: n - 2, // deal() advances the dealer, so the host (seat 0) starts round 1
    current: 0,
    hands: seats.map(() => []),
    stock: [],
    discard: [],
    melds: [],
    opened: seats.map(() => false),
    turn: freshTurn(),
    scores: seats.map(() => 0),
    targetScore,
    result: null,
    matchWinners: [],
    nextMeldId: 1,
    log: [],
    shownJokers: [],
    chat: [],
  };
}

export function botName(state: FourteenState, seat: number): string {
  const names = ["Layla", "Karim", "Nour", "Tarek"];
  const used = state.seats.filter((s, i) => i !== seat && s.kind === "bot").length;
  return `${names[(seat + used) % names.length]} 🤖`;
}

export function joinSeat(state: FourteenState, name: string, clientId: string): Result<{ state: FourteenState; seat: number }> {
  if (state.phase !== "lobby") return err("The game has already started.");
  const seat = state.seats.findIndex((s) => s.kind === "open");
  if (seat === -1) return err("This game is full.");
  const s = clone(state);
  s.seats[seat] = { kind: "human", name, clientId };
  return ok({ state: s, seat });
}

/** Host-only: turn an open seat into a computer player, or reopen a computer seat / kick a human. */
export function setSeatKind(state: FourteenState, seat: number, kind: "bot" | "open"): Result<FourteenState> {
  if (state.phase !== "lobby") return err("The game has already started.");
  if (seat === 0) return err("The host can't be removed.");
  const s = clone(state);
  s.seats[seat] = kind === "bot" ? { kind: "bot", name: botName(s, seat) } : { kind: "open", name: "" };
  return ok(s);
}

/** Let a returning player (new tab, cleared storage) take back a human seat. */
export function claimSeat(state: FourteenState, seat: number, clientId: string): Result<FourteenState> {
  if (state.seats[seat]?.kind !== "human") return err("That seat can't be claimed.");
  const s = clone(state);
  s.seats[seat].clientId = clientId;
  return ok(s);
}

export function canStart(state: FourteenState): boolean {
  return state.phase === "lobby" && state.seats.every((s) => s.kind !== "open");
}

// ─── Dealing ──────────────────────────────────────────────────────────────────

function deal(s: FourteenState, rng: Rng) {
  const n = s.seats.length;
  const deck = shuffle(createDeck(), rng);
  s.hands = s.seats.map(() => []);
  s.dealer = (s.dealer + 1) % n;
  s.current = (s.dealer + 1) % n; // first player gets 15 cards and starts by playing/discarding
  for (let i = 0; i < n; i++) {
    const size = R.handSize + (i === s.current ? 1 : 0);
    s.hands[i] = deck.splice(0, size);
  }
  s.stock = deck;
  s.discard = [];
  s.melds = [];
  s.opened = s.seats.map(() => false);
  s.nextMeldId = 1;
  s.shownJokers = [];
  s.result = null;
  s.round += 1;
  s.turn = freshTurn();
  beginPlay(s);
}

function beginPlay(s: FourteenState) {
  s.phase = "play";
  s.turn.startHand = clone(s.hands[s.current]);
  s.turn.startMelds = clone(s.melds);
  s.turn.startOpened = s.opened[s.current];
  s.turn.startNextMeldId = s.nextMeldId;
}

export function startMatch(state: FourteenState, rng: Rng = Math.random): Result<FourteenState> {
  if (!canStart(state)) return err("Fill every seat before starting.");
  const s = clone(state);
  s.scores = s.seats.map(() => 0);
  s.round = 0;
  s.matchWinners = [];
  s.log = [];
  deal(s, rng);
  addLog(s, `Round 1 — ${s.seats[s.current].name} starts.`);
  return ok(s);
}

// ─── Using the discard pile ───────────────────────────────────────────────────

/**
 * The top discard may only be taken if it can be put to use this turn: either
 * added to a meld already on the table, or used in a new meld (and for a player
 * who hasn't opened yet, together reaching the 51-point opening minimum).
 */
export function canUseDiscard(state: FourteenState, seat: number): boolean {
  const top = state.discard[state.discard.length - 1];
  if (!top) return false;
  const hand = state.hands[seat];
  const sol = solveMelds([...hand, top], { maxCards: hand.length, mustUse: top });
  if (!state.opened[seat]) return !!sol && sol.points >= R.openingMinimum;
  if (sol) return true;
  return state.melds.some((m) => tryAdd(m, top, true).ok || tryAdd(m, top, false).ok);
}

// ─── Actions ──────────────────────────────────────────────────────────────────

function reshuffleIfNeeded(s: FourteenState, rng: Rng): boolean {
  if (s.stock.length > 0) return true;
  if (s.discard.length <= 1) return false;
  const top = s.discard.pop()!;
  s.stock = shuffle(s.discard, rng);
  s.discard = [top];
  addLog(s, "The deck ran out — the discard pile was reshuffled.");
  return true;
}

function endRound(s: FourteenState, winner: number | null) {
  const shown = s.shownJokers ?? [];
  const roundPoints = s.seats.map((_, i) => (i === winner ? R.winBonus : handValue(s.hands[i], shown)));
  s.scores = s.scores.map((v, i) => v + roundPoints[i]);
  const result: RoundResult = { winner, roundPoints, hands: clone(s.hands), shownJokers: [...shown] };
  s.result = result;
  if (winner === null) addLog(s, "Nobody could go out — the round ends.");
  else addLog(s, `${s.seats[winner].name} went out!`);

  if (s.scores.some((v) => v >= s.targetScore)) {
    const low = Math.min(...s.scores);
    s.matchWinners = s.scores.map((v, i) => (v === low ? i : -1)).filter((i) => i >= 0);
    s.phase = "matchOver";
  } else {
    s.phase = "roundOver";
  }
}

// ─── Cards that fit the table can't be thrown away ───────────────────────────

/** The meld on the table a (non-joker) card could be added to, if any. */
export function meldCardFits(state: FourteenState, card: Card): Meld | null {
  if (isJoker(card)) return null;
  return state.melds.find((m) => tryAdd(m, card, true).ok || tryAdd(m, card, false).ok) ?? null;
}

export function describeMeld(state: FourteenState, m: Meld, viewer: number | null): string {
  const owner = m.owner === viewer ? "your" : `${state.seats[m.owner]?.name.replace(" 🤖", "") ?? "a"}'s`;
  const what =
    m.kind === "set"
      ? `set of ${rankLabel(m.rank ?? 0)}s`
      : `${SUIT_SYMBOL[m.suit as keyof typeof SUIT_SYMBOL] ?? ""} run`;
  return `${owner} ${what}`;
}

/**
 * A card that could be added to a meld on the table may not be discarded —
 * unless it's your last card, or every other card you could throw away fits too
 * (jokers aside), so nobody is ever stuck.
 */
export function discardBlockReason(state: FourteenState, seat: number, cardId: number): string | null {
  const hand = state.hands[seat] ?? [];
  const card = hand.find((c) => c.id === cardId);
  if (!card || hand.length <= 1) return null;
  const meld = meldCardFits(state, card);
  if (!meld) return null;
  const hasAlternative = hand.some((c) => c.id !== card.id && !isJoker(c) && !meldCardFits(state, c));
  if (!hasAlternative) return null;
  return `The ${cardLabel(card)} fits ${describeMeld(state, meld, seat)} on the table, so you can't throw it away.`;
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

export const CHAT_LIMIT = 60;

export function addChat(state: FourteenState, seat: number, text: string, now: number = Date.now()): Result<FourteenState> {
  const t = text.trim().replace(/\s+/g, " ").slice(0, 200);
  if (!t) return err("Type a message first.");
  if (state.seats[seat]?.kind !== "human") return err("Only players can chat.");
  const s = clone(state);
  const chat: ChatMessage[] = s.chat ?? [];
  chat.push({ id: (chat[chat.length - 1]?.id ?? 0) + 1, seat, text: t, at: now });
  if (chat.length > CHAT_LIMIT) chat.splice(0, chat.length - CHAT_LIMIT);
  s.chat = chat;
  return ok(s);
}

export function applyAction(
  state: FourteenState,
  seat: number,
  action: Action,
  rng: Rng = Math.random
): Result<FourteenState> {
  const s = clone(state);
  const name = s.seats[seat]?.name ?? "Someone";

  // Between rounds anyone seated may move things along.
  if (action.type === "nextRound") {
    if (s.phase !== "roundOver") return err("The round isn't over.");
    deal(s, rng);
    addLog(s, `Round ${s.round} — ${s.seats[s.current].name} starts.`);
    return ok(s);
  }
  if (action.type === "endMatch") {
    if (s.phase !== "roundOver") return err("You can only end the match between rounds.");
    const low = Math.min(...s.scores);
    s.matchWinners = s.scores.map((v, i) => (v === low ? i : -1)).filter((i) => i >= 0);
    s.phase = "matchOver";
    addLog(s, "The match was ended early.");
    return ok(s);
  }
  if (action.type === "newMatch") {
    if (s.phase !== "matchOver") return err("The match isn't over.");
    s.scores = s.seats.map(() => 0);
    s.round = 0;
    s.matchWinners = [];
    s.log = [];
    deal(s, rng);
    addLog(s, `New match — ${s.seats[s.current].name} starts.`);
    return ok(s);
  }

  if (s.phase !== "draw" && s.phase !== "play") return err("No round in progress.");

  // Showing a joker is allowed at any point in the round, on anyone's turn.
  if (action.type === "showJoker") {
    const card = s.hands[seat]?.find((c) => c.id === action.cardId);
    if (!card || !isJoker(card)) return err("You don't have that joker.");
    const shown = (s.shownJokers ??= []);
    if (shown.includes(card.id)) return err("You've already shown that joker.");
    shown.push(card.id);
    addLog(s, `${name} showed a joker ★`);
    return ok(s);
  }

  if (seat !== s.current) return err("It's not your turn.");
  const hand = s.hands[seat];

  switch (action.type) {
    case "draw": {
      if (s.phase !== "draw") return err("You've already drawn.");
      if (action.from === "stock") {
        if (!reshuffleIfNeeded(s, rng)) {
          endRound(s, null);
          return ok(s);
        }
        const drawn = s.stock.pop()!;
        hand.push(drawn);
        s.turn.drawnCard = drawn.id;
        addLog(s, `${name} drew from the deck.`);
      } else {
        if (s.discard.length === 0) return err("The discard pile is empty.");
        if (!canUseDiscard(s, seat))
          return err("You can only take the discard if you can use it right away in a meld.");
        const card = s.discard.pop()!;
        hand.push(card);
        s.turn.takenDiscard = card.id;
        s.turn.drawnCard = card.id;
        addLog(s, `${name} took the ${cardLabel(card)}.`);
      }
      beginPlay(s);
      return ok(s);
    }

    case "meld": {
      if (s.phase !== "play") return err("Draw a card first.");
      if (action.groups.length === 0) return err("Select cards to meld.");
      const used = new Set<number>();
      const arranged: Omit<Meld, "id" | "owner">[] = [];
      for (const g of action.groups) {
        const cards: Card[] = [];
        for (const id of g.cardIds) {
          const c = hand.find((h) => h.id === id);
          if (!c || used.has(id)) return err("Those cards aren't all in your hand.");
          used.add(id);
          cards.push(c);
        }
        const res = arrangeGroup(cards, g.jokerHigh ?? true);
        if (!res.ok) return err(res.error);
        arranged.push(res.value);
      }
      if (used.size >= hand.length) return err("Keep one card back — you must discard to end your turn.");
      const total = arranged.reduce((sum, m) => sum + meldPoints(m), 0);
      if (!s.opened[seat] && total < R.openingMinimum)
        return err(`Your first meld must total at least ${R.openingMinimum} points (this is ${total}).`);

      s.hands[seat] = hand.filter((c) => !used.has(c.id));
      for (const m of arranged) s.melds.push({ ...m, id: s.nextMeldId++, owner: seat });
      if (!s.opened[seat]) {
        s.opened[seat] = true;
        s.turn.openedThisTurn = true;
        addLog(s, `${name} opened with ${total} points.`);
      } else {
        addLog(s, `${name} melded ${used.size} cards.`);
      }
      return ok(s);
    }

    case "add": {
      if (s.phase !== "play") return err("Draw a card first.");
      if (!s.opened[seat]) return err("You must open with 51 points before adding to melds.");
      if (hand.length < 2) return err("Keep one card back — you must discard to end your turn.");
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) return err("That card isn't in your hand.");
      const idx = s.melds.findIndex((m) => m.id === action.meldId);
      if (idx === -1) return err("That meld doesn't exist.");
      const res = tryAdd(s.melds[idx], card, action.jokerHigh ?? true);
      if (!res.ok) return err(res.error);
      if (s.melds[idx].owner !== seat) s.turn.addedToOthers = true;
      s.melds[idx] = res.value;
      s.hands[seat] = hand.filter((c) => c.id !== card.id);
      addLog(s, `${name} added ${cardLabel(card)} to a meld.`);
      return ok(s);
    }

    case "swapJoker": {
      if (s.phase !== "play") return err("Draw a card first.");
      if (!s.opened[seat]) return err("You must open with 51 points before swapping a joker.");
      if (s.turn.takenDiscard != null && hand.some((c) => c.id === s.turn.takenDiscard))
        return err("Meld the card you took from the discard pile first.");
      if (s.turn.takenJoker != null && hand.some((c) => c.id === s.turn.takenJoker))
        return err("Use the joker you already took first.");
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) return err("That card isn't in your hand.");
      const idx = s.melds.findIndex((m) => m.id === action.meldId);
      if (idx === -1) return err("That meld doesn't exist.");
      const swap = trySwapJoker(s.melds[idx], card);
      if (!swap.ok) return err(swap.error);

      // The joker you take has to be put to use this turn, so make sure that's possible.
      const newHand = [...hand.filter((c) => c.id !== card.id), swap.value.joker];
      const newMelds = s.melds.map((m, i) => (i === idx ? swap.value.meld : m));
      const usable =
        (newHand.length >= 2 && newMelds.some((m) => tryAdd(m, swap.value.joker, true).ok || tryAdd(m, swap.value.joker, false).ok)) ||
        !!solveMelds(newHand, { maxCards: newHand.length - 1, mustUse: swap.value.joker });
      if (!usable) return err("You can only take the joker if you can use it right away.");

      if (s.melds[idx].owner !== seat) s.turn.addedToOthers = true;
      s.melds = newMelds;
      s.hands[seat] = newHand;
      s.turn.takenJoker = swap.value.joker.id;
      // A joker taken off the table is a new, hidden joker for its new holder.
      if (s.shownJokers) s.shownJokers = s.shownJokers.filter((id) => id !== swap.value.joker.id);
      addLog(s, `${name} swapped the ${cardLabel(card)} for a joker.`);
      return ok(s);
    }

    case "undo": {
      if (s.phase !== "play" || !s.turn.startHand || !s.turn.startMelds) return err("Nothing to undo.");
      s.hands[seat] = clone(s.turn.startHand);
      s.melds = clone(s.turn.startMelds);
      s.opened[seat] = s.turn.startOpened;
      s.nextMeldId = s.turn.startNextMeldId;
      s.turn.openedThisTurn = false;
      s.turn.addedToOthers = false;
      s.turn.takenJoker = null;
      return ok(s);
    }

    case "discard": {
      if (s.phase !== "play") return err("Draw a card first.");
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) return err("That card isn't in your hand.");
      if (s.turn.takenDiscard != null && hand.some((c) => c.id === s.turn.takenDiscard))
        return err("You must meld the card you took from the discard pile first.");
      if (s.turn.takenJoker != null && hand.some((c) => c.id === s.turn.takenJoker))
        return err("You must use the joker you took first.");
      const blocked = discardBlockReason(s, seat, card.id);
      if (blocked) return err(blocked);
      s.hands[seat] = hand.filter((c) => c.id !== card.id);
      s.discard.push(card);
      addLog(s, `${name} discarded the ${cardLabel(card)}.`);
      if (s.hands[seat].length === 0) {
        endRound(s, seat);
        return ok(s);
      }
      s.current = (s.current + 1) % s.seats.length;
      s.phase = "draw";
      s.turn = freshTurn();
      return ok(s);
    }
  }
}
