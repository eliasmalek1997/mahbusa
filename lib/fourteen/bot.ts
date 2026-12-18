import { Action, Card, FourteenState, FOURTEEN_RULES as R } from "./types";
import { cardValue, isJoker } from "./cards";
import { tryAdd } from "./melds";
import { solveMelds } from "./solver";
import { canUseDiscard } from "./engine";

/**
 * The computer player. `botStep` returns the single next action for the seat
 * whose turn it is; call it repeatedly until the turn passes.
 */

function findAdd(state: FourteenState, card: Card): Action | null {
  for (const m of state.melds) {
    for (const high of [true, false]) {
      if (tryAdd(m, card, high).ok) return { type: "add", meldId: m.id, cardId: card.id, jokerHigh: high };
    }
  }
  return null;
}

/** Lower = more expendable. */
function keepScore(card: Card, hand: Card[], state: FourteenState): number {
  if (isJoker(card)) return 1000;
  let score = 0;
  for (const o of hand) {
    if (o.id === card.id || isJoker(o)) continue;
    if (o.rank === card.rank && o.suit !== card.suit) score += 4; // set partner
    if (o.suit === card.suit) {
      let d = Math.abs(o.rank - card.rank);
      if (card.rank === 1) d = Math.min(d, 14 - o.rank);
      if (o.rank === 1) d = Math.min(d, 14 - card.rank);
      if (d === 1) score += 5; // run neighbour
      else if (d === 2) score += 3; // run with a gap
    }
    if (o.rank === card.rank && o.suit === card.suit) score -= 2; // useless duplicate
  }
  if (state.melds.some((m) => tryAdd(m, card, true).ok || tryAdd(m, card, false).ok)) score += 6;
  return score - cardValue(card) * 0.35;
}

function chooseDiscard(hand: Card[], state: FourteenState): Card {
  let worst = hand[0];
  let worstScore = Infinity;
  for (const c of hand) {
    const k = keepScore(c, hand, state);
    if (k < worstScore) {
      worstScore = k;
      worst = c;
    }
  }
  return worst;
}

export function botStep(state: FourteenState, seat: number): Action {
  const hand = state.hands[seat];

  if (state.phase === "draw") {
    return { type: "draw", from: canUseDiscard(state, seat) ? "discard" : "stock" };
  }

  const taken = state.turn.takenDiscard;
  const takenCard = taken !== null ? hand.find((c) => c.id === taken) ?? null : null;
  const maxCards = hand.length - 1;

  if (state.opened[seat]) {
    if (takenCard && hand.length >= 2) {
      const add = findAdd(state, takenCard);
      if (add) return add;
    }
    const sol = maxCards > 0 ? solveMelds(hand, { maxCards, mustUse: takenCard }) : null;
    if (sol) return { type: "meld", groups: sol.groups };
    if (hand.length >= 2) {
      for (const c of hand) {
        if (c.id === taken) continue;
        const add = findAdd(state, c);
        if (add) return add;
      }
    }
  } else {
    const sol = maxCards > 0 ? solveMelds(hand, { maxCards, mustUse: takenCard }) : null;
    if (sol && sol.points >= R.openingMinimum) return { type: "meld", groups: sol.groups };
  }

  const pool = takenCard ? hand.filter((c) => c.id !== takenCard.id) : hand;
  return { type: "discard", cardId: chooseDiscard(pool.length ? pool : hand, state).id };
}

