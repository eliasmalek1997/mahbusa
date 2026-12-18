import { Card, Meld, MeldCard, Result, Suit } from "./types";
import { SUITS, isJoker, rankValue } from "./cards";

type MeldShape = Omit<Meld, "id" | "owner">;

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const err = <T>(error: string): Result<T> => ({ ok: false, error });

export function meldPoints(m: Pick<Meld, "cards">): number {
  return m.cards.reduce((s, mc) => s + rankValue(mc.rank), 0);
}

function buildSet(rank: number, nat: Card[], joker: Card | undefined): MeldShape {
  const cards: MeldCard[] = nat
    .slice()
    .sort((a, b) => SUITS.indexOf(a.suit as Suit) - SUITS.indexOf(b.suit as Suit))
    .map((card) => ({ card, rank, suit: card.suit as Suit }));
  if (joker) cards.push({ card: joker, rank, suit: null });
  return { kind: "set", rank, cards };
}

/** Try to read the naturals (plus at most one joker) as a run, with the ace low or high. */
function tryRun(
  nat: Card[],
  joker: Card | undefined,
  aceHigh: boolean,
  jokerHigh: boolean
): MeldShape | null {
  const suit = nat[0].suit as Suit;
  const posOf = (c: Card) => (c.rank === 1 && aceHigh ? 14 : c.rank);
  const sorted = nat.slice().sort((a, b) => posOf(a) - posOf(b));
  const positions = sorted.map(posOf);
  if (new Set(positions).size !== positions.length) return null;

  const min = positions[0];
  const max = positions[positions.length - 1];
  const missing = max - min + 1 - nat.length;
  const jokers = joker ? 1 : 0;
  if (missing > jokers) return null;

  const cards: MeldCard[] = sorted.map((card) => ({ card, rank: posOf(card), suit }));

  if (missing === 1 && joker) {
    const gap = positions.find((p, i) => i > 0 && p - positions[i - 1] === 2)! - 1;
    cards.push({ card: joker, rank: gap, suit });
  } else if (missing === 0 && joker) {
    const canHigh = max + 1 <= 14;
    const canLow = min - 1 >= 1;
    const goHigh = jokerHigh ? canHigh : !canLow;
    if (goHigh ? !canHigh : !canLow) return null;
    cards.push({ card: joker, rank: goHigh ? max + 1 : min - 1, suit });
  }

  cards.sort((a, b) => a.rank - b.rank);
  if (cards.length < 3 || cards.length > 13) return null;
  return { kind: "run", suit, cards };
}

/**
 * Work out whether `cards` form a legal meld and how they should sit on the table.
 *  - Set: 3–4 cards of one rank, all different suits.
 *  - Run: 3–13 cards of one suit in sequence (ace low or high, no wrap-around).
 *  - At most one joker per meld, and at least two real cards.
 */
export function arrangeGroup(cards: Card[], jokerHigh = true): Result<MeldShape> {
  if (cards.length < 3) return err("A meld needs at least 3 cards.");
  const jokers = cards.filter(isJoker);
  const nat = cards.filter((c) => !isJoker(c));
  if (jokers.length > 1) return err("Only one joker per meld.");
  if (nat.length < 2) return err("A meld needs at least 2 real cards besides the joker.");

  if (nat.every((c) => c.rank === nat[0].rank)) {
    if (cards.length > 4) return err("A set has at most 4 cards.");
    if (new Set(nat.map((c) => c.suit)).size !== nat.length)
      return err("A set needs cards of different suits.");
    return ok(buildSet(nat[0].rank, nat, jokers[0]));
  }

  if (!nat.every((c) => c.suit === nat[0].suit))
    return err("Use 3–4 of a kind in different suits, or a run in one suit.");
  if (cards.length > 13) return err("A run has at most 13 cards.");

  const hasAce = nat.some((c) => c.rank === 1);
  for (const aceHigh of hasAce ? [false, true] : [false]) {
    const run = tryRun(nat, jokers[0], aceHigh, jokerHigh);
    if (run) return ok(run);
  }
  return err("Those cards are not a valid run (needs 3+ in order, same suit).");
}

/**
 * Replace the joker in a table meld with the real card it stands in for.
 * Returns the updated meld and the joker that comes out of it.
 */
export function trySwapJoker(meld: Meld, card: Card): Result<{ meld: Meld; joker: Card }> {
  const at = meld.cards.findIndex((mc) => isJoker(mc.card));
  if (at === -1) return err("There's no joker in that meld.");
  if (isJoker(card)) return err("Swap a joker for a real card.");
  const slot = meld.cards[at];

  if (meld.kind === "set") {
    if (card.rank !== meld.rank) return err("That card is a different rank than the set.");
    if (meld.cards.some((mc) => mc.suit === card.suit)) return err("That suit is already in the set.");
    const cards = meld.cards
      .map((mc, i) => (i === at ? { card, rank: meld.rank!, suit: card.suit as Suit } : mc))
      .sort((a, b) => {
        const sa = a.suit ? SUITS.indexOf(a.suit) : 99;
        const sb = b.suit ? SUITS.indexOf(b.suit) : 99;
        return sa - sb;
      });
    return ok({ meld: { ...meld, cards }, joker: slot.card });
  }

  const fits = card.suit === meld.suit && (card.rank === slot.rank || (card.rank === 1 && slot.rank === 14));
  if (!fits) return err("That's not the card the joker is standing in for.");
  const cards = meld.cards.map((mc, i) => (i === at ? { card, rank: slot.rank, suit: meld.suit! } : mc));
  return ok({ meld: { ...meld, cards }, joker: slot.card });
}

/** Add one card to an existing meld, returning the extended meld. */
export function tryAdd(meld: Meld, card: Card, jokerHigh = true): Result<Meld> {
  const hasJoker = meld.cards.some((mc) => isJoker(mc.card));

  if (meld.kind === "set") {
    if (meld.cards.length >= 4) return err("That set is already full.");
    if (isJoker(card)) {
      if (hasJoker) return err("That meld already has a joker.");
      return ok({ ...meld, cards: [...meld.cards, { card, rank: meld.rank!, suit: null }] });
    }
    if (card.rank !== meld.rank) return err("That card is a different rank.");
    if (meld.cards.some((mc) => mc.suit === card.suit)) return err("That suit is already in the set.");
    const cards = [...meld.cards, { card, rank: meld.rank!, suit: card.suit as Suit }].sort((a, b) => {
      const sa = a.suit ? SUITS.indexOf(a.suit) : 99;
      const sb = b.suit ? SUITS.indexOf(b.suit) : 99;
      return sa - sb;
    });
    return ok({ ...meld, cards });
  }

  // run
  if (meld.cards.length >= 13) return err("That run is already full.");
  const start = meld.cards[0].rank;
  const end = meld.cards[meld.cards.length - 1].rank;
  const suit = meld.suit!;

  if (isJoker(card)) {
    if (hasJoker) return err("That meld already has a joker.");
    const canHigh = end + 1 <= 14;
    const canLow = start - 1 >= 1;
    if (!canHigh && !canLow) return err("The run can't be extended.");
    const goHigh = jokerHigh ? canHigh : !canLow;
    return goHigh
      ? ok({ ...meld, cards: [...meld.cards, { card, rank: end + 1, suit }] })
      : ok({ ...meld, cards: [{ card, rank: start - 1, suit }, ...meld.cards] });
  }

  if (card.suit !== suit) return err("That card is the wrong suit for this run.");
  const r = card.rank;
  const options: { pos: number; high: boolean }[] = [];
  if (r === end + 1 && r <= 13) options.push({ pos: r, high: true });
  if (r === start - 1 && r >= 2) options.push({ pos: r, high: false });
  if (r === 1) {
    if (start === 2) options.push({ pos: 1, high: false });
    if (end === 13) options.push({ pos: 14, high: true });
  }
  if (options.length === 0) return err("That card doesn't extend the run.");
  const pick = options.find((o) => o.high === jokerHigh) ?? options[0];
  const mc: MeldCard = { card, rank: pick.pos, suit };
  return ok({ ...meld, cards: pick.high ? [...meld.cards, mc] : [mc, ...meld.cards] });
}
