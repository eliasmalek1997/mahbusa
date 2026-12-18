import { Card, Suit } from "./types";

export const SUITS: Suit[] = ["S", "H", "D", "C"];
export const SUIT_SYMBOL: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };

export type Rng = () => number;

export function isJoker(c: Card): boolean {
  return c.suit === "J";
}

export function isRed(suit: Suit | "J" | null): boolean {
  return suit === "H" || suit === "D";
}

/** Two 52-card decks plus two jokers = 106 cards. */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  let id = 0;
  for (let copy = 0; copy < 2; copy++) {
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) cards.push({ id: id++, rank, suit });
    }
  }
  cards.push({ id: id++, rank: 0, suit: "J" });
  cards.push({ id: id++, rank: 0, suit: "J" });
  return cards;
}

export function shuffle<T>(items: T[], rng: Rng = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Deterministic RNG for tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Points for a rank / run position: Ace 11 (low or high), face cards 10, otherwise face value. */
export function rankValue(rank: number): number {
  if (rank === 1 || rank === 14) return 11;
  if (rank >= 10) return 10;
  return rank;
}

/** Points for a card left in hand when the round ends. A joker you showed counts 5, a hidden one 25. */
export function cardValue(c: Card, shown = false): number {
  return isJoker(c) ? (shown ? 5 : 25) : rankValue(c.rank);
}

export function handValue(hand: Card[], shownJokers: readonly number[] = []): number {
  return hand.reduce((sum, c) => sum + cardValue(c, shownJokers.includes(c.id)), 0);
}

export function rankLabel(rank: number): string {
  if (rank === 1 || rank === 14) return "A";
  if (rank === 11) return "J";
  if (rank === 12) return "Q";
  if (rank === 13) return "K";
  return String(rank);
}

export function cardLabel(c: Card): string {
  return isJoker(c) ? "Joker" : `${rankLabel(c.rank)}${SUIT_SYMBOL[c.suit as Suit]}`;
}

/** Index 0..51 of a (suit, rank) pair, ignoring which deck it came from. */
export function typeIndex(suit: Suit, rank: number): number {
  return SUITS.indexOf(suit) * 13 + (rank - 1);
}

export function sortBySuit(hand: Card[]): Card[] {
  return hand.slice().sort((a, b) => {
    const sa = isJoker(a) ? 99 : SUITS.indexOf(a.suit as Suit);
    const sb = isJoker(b) ? 99 : SUITS.indexOf(b.suit as Suit);
    return sa - sb || a.rank - b.rank || a.id - b.id;
  });
}

export function sortByRank(hand: Card[]): Card[] {
  return hand.slice().sort((a, b) => {
    const ra = isJoker(a) ? 99 : a.rank;
    const rb = isJoker(b) ? 99 : b.rank;
    return ra - rb || SUITS.indexOf(a.suit as Suit) - SUITS.indexOf(b.suit as Suit) || a.id - b.id;
  });
}
