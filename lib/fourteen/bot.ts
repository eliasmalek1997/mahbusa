import { Action, Card, FourteenState, FOURTEEN_RULES as R } from "./types";
import { cardValue, isJoker } from "./cards";
import { tryAdd } from "./melds";
import { solveMelds } from "./solver";
import { applyAction, canUseDiscard, discardBlockReason } from "./engine";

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

  // Always show a joker straight away: a shown joker only costs 5 if we're caught with it.
  // (A joker just swapped off the table gets used this turn anyway.)
  const hidden = hand.find(
    (c) => isJoker(c) && c.id !== state.turn.takenJoker && !(state.shownJokers ?? []).includes(c.id)
  );
  if (hidden) return { type: "showJoker", cardId: hidden.id };

  if (state.phase === "draw") {
    return { type: "draw", from: canUseDiscard(state, seat) ? "discard" : "stock" };
  }

  // A card we're obliged to use this turn: one taken from the discard pile, or a joker swapped off the table.
  const obligations = [state.turn.takenDiscard ?? null, state.turn.takenJoker ?? null];
  const mustCard = hand.find((c) => obligations.includes(c.id)) ?? null;
  const maxCards = hand.length - 1;

  if (state.opened[seat]) {
    if (mustCard && hand.length >= 2) {
      const add = findAdd(state, mustCard);
      if (add) return add;
    }
    const sol = maxCards > 0 ? solveMelds(hand, { maxCards, mustUse: mustCard }) : null;
    if (sol) return { type: "meld", groups: sol.groups };

    // Swap a real card in for a joker on the table (the engine checks we can then use the joker).
    if (!mustCard) {
      for (const m of state.melds) {
        if (!m.cards.some((mc) => isJoker(mc.card))) continue;
        for (const c of hand) {
          if (isJoker(c)) continue;
          const swap: Action = { type: "swapJoker", meldId: m.id, cardId: c.id };
          if (applyAction(state, seat, swap).ok) return swap;
        }
      }
    }

    if (hand.length >= 2) {
      for (const c of hand) {
        if (c.id === mustCard?.id) continue;
        // Keep jokers: dumping one onto a meld that's already complete wastes it.
        // Only play one as the way out (one other card left to discard).
        if (isJoker(c) && hand.length > 2) continue;
        const add = findAdd(state, c);
        if (add) return add;
      }
    }
  } else {
    const sol = maxCards > 0 ? solveMelds(hand, { maxCards, mustUse: mustCard }) : null;
    if (sol && sol.points >= R.openingMinimum) return { type: "meld", groups: sol.groups };
  }

  let pool = mustCard ? hand.filter((c) => c.id !== mustCard.id) : hand;
  if (!pool.length) pool = hand;
  // Cards that fit a meld on the table can't be discarded.
  const allowed = pool.filter((c) => !discardBlockReason(state, seat, c.id));
  return { type: "discard", cardId: chooseDiscard(allowed.length ? allowed : pool, state).id };
}

