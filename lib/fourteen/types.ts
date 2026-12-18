// ─── Cards ────────────────────────────────────────────────────────────────────

export type Suit = "S" | "H" | "D" | "C";
export type CardSuit = Suit | "J"; // "J" = joker

export interface Card {
  id: number;      // unique within the 106-card shoe (two decks + two jokers)
  rank: number;    // 1 (Ace) … 13 (King); 0 for jokers
  suit: CardSuit;
}

// ─── Melds on the table ───────────────────────────────────────────────────────

/** A card as it sits in a meld, with the rank/suit it stands for (matters for jokers). */
export interface MeldCard {
  card: Card;
  rank: number;       // runs: position 1..14 (1 = low ace, 14 = high ace). sets: the set's rank
  suit: Suit | null;  // null = a joker standing in for "whichever suit is missing" in a set
}

export interface Meld {
  id: number;
  owner: number;      // seat that laid it down
  kind: "set" | "run";
  rank?: number;      // sets only
  suit?: Suit;        // runs only
  cards: MeldCard[];  // runs are in ascending order
}

// ─── Seats & state ────────────────────────────────────────────────────────────

export type SeatKind = "human" | "bot" | "open";

export interface Seat {
  kind: SeatKind;
  name: string;
  clientId?: string; // identifies the browser that owns a human seat
}

export type Phase = "lobby" | "draw" | "play" | "roundOver" | "matchOver";

export interface TurnInfo {
  takenDiscard: number | null; // id of the card taken from the discard pile this turn (must be melded)
  takenJoker?: number | null;  // id of a joker swapped off the table this turn (must be melded)
  drawnCard?: number | null;   // id of the card drawn this turn (so the UI can point it out)
  addedToOthers: boolean;      // added a card to a meld laid by another player this turn
  openedThisTurn: boolean;     // made the opening (≥51) meld during this turn
  // Snapshot taken when the play phase starts, so a botched turn can be undone.
  startHand: Card[] | null;
  startMelds: Meld[] | null;
  startOpened: boolean;
  startNextMeldId: number;
}

export interface RoundResult {
  winner: number | null;   // null if the round ended with nobody going out
  roundPoints: number[];   // points added to each seat this round
  hands: Card[][];         // cards left in each hand when the round ended
  shownJokers?: number[];  // jokers that had been shown (they count 5, not 25)
}

export interface ChatMessage {
  id: number;
  seat: number;
  text: string;
  at: number; // ms since epoch
}

export interface FourteenState {
  seats: Seat[];
  phase: Phase;
  round: number;
  dealer: number;
  current: number;
  hands: Card[][];
  stock: Card[];
  discard: Card[];         // last element = top of pile
  melds: Meld[];
  opened: boolean[];
  turn: TurnInfo;
  scores: number[];
  targetScore: number;
  result: RoundResult | null;
  matchWinners: number[];
  nextMeldId: number;
  log: string[];
  /** Jokers their holders have shown to the table this round (by card id). */
  shownJokers?: number[];
  chat?: ChatMessage[];
}

// ─── Actions ──────────────────────────────────────────────────────────────────

export interface MeldGroup {
  cardIds: number[];
  jokerHigh?: boolean; // where a joker goes when it could extend a run at either end
}

export type Action =
  | { type: "draw"; from: "stock" | "discard" }
  | { type: "meld"; groups: MeldGroup[] }
  | { type: "add"; meldId: number; cardId: number; jokerHigh?: boolean }
  | { type: "swapJoker"; meldId: number; cardId: number } // put the real card in, take the joker
  | { type: "discard"; cardId: number }
  | { type: "showJoker"; cardId: number } // any time in the round, even on someone else's turn
  | { type: "undo" }
  | { type: "nextRound" }
  | { type: "newMatch" }
  | { type: "endMatch" };

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

// ─── Persistence ──────────────────────────────────────────────────────────────

export interface FourteenRecord {
  room_code: string;
  status: "waiting" | "active" | "complete";
  state: FourteenState;
  version: number; // bumped on every write; used for optimistic concurrency
  created_at: string;
  updated_at: string;
}

// ─── Rules constants ──────────────────────────────────────────────────────────

export const FOURTEEN_RULES = {
  handSize: 14,
  openingMinimum: 51,
  winBonus: -10,
  jokerValue: 25,       // a joker caught in your hand…
  shownJokerValue: 5,   // …unless you showed it
  lowCards: 3,          // everyone is alerted when a player gets down to this many cards
  targetScore: 201,
  minPlayers: 2,
  maxPlayers: 4,
} as const;
