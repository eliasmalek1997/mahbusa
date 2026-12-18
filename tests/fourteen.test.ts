import { describe, it, expect } from "vitest";
import { Card, FourteenState, Suit, Meld } from "../lib/fourteen/types";
import { createDeck, handValue, seededRng, cardValue } from "../lib/fourteen/cards";
import { arrangeGroup, meldPoints, tryAdd, trySwapJoker } from "../lib/fourteen/melds";
import { solveMelds } from "../lib/fourteen/solver";
import {
  CHAT_LIMIT,
  addChat,
  applyAction,
  canStart,
  discardBlockReason,
  canUseDiscard,
  createLobby,
  joinSeat,
  setSeatKind,
  startMatch,
} from "../lib/fourteen/engine";
import { botStep } from "../lib/fourteen/bot";
import { groupCards, moveCard, orderHand, shiftCard } from "../lib/fourteen/handOrder";

let nextId = 1000;
const c = (rank: number, suit: Suit | "J"): Card => ({ id: nextId++, rank, suit });
const J = () => c(0, "J");

function group(...cards: Card[]) {
  const r = arrangeGroup(cards);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

/** A 2-player game in the "play" phase with hand contents of our choosing. */
function playState(hand0: Card[], opts: Partial<FourteenState> = {}): FourteenState {
  const lobby = createLobby("Ann", "a", 2);
  const withBot = setSeatKind(lobby, 1, "bot");
  if (!withBot.ok) throw new Error(withBot.error);
  const started = startMatch(withBot.value, seededRng(1));
  if (!started.ok) throw new Error(started.error);
  const s = started.value;
  s.current = 0;
  s.phase = "play";
  s.hands[0] = hand0;
  s.turn.startHand = JSON.parse(JSON.stringify(hand0));
  s.turn.startMelds = [];
  return { ...s, ...opts };
}

describe("deck & values", () => {
  it("has 106 unique cards: two decks plus two jokers", () => {
    const d = createDeck();
    expect(d).toHaveLength(106);
    expect(new Set(d.map((x) => x.id)).size).toBe(106);
    expect(d.filter((x) => x.suit === "J")).toHaveLength(2);
  });
  it("values: ace 11, faces 10, joker 25", () => {
    expect(cardValue(c(1, "S"))).toBe(11);
    expect(cardValue(c(13, "H"))).toBe(10);
    expect(cardValue(c(7, "D"))).toBe(7);
    expect(cardValue(J())).toBe(25);
    expect(handValue([c(2, "S"), c(9, "S"), c(12, "H")])).toBe(21); // example from the rules
  });
});

describe("arrangeGroup", () => {
  it("accepts sets of 3 and 4 with distinct suits", () => {
    expect(arrangeGroup([c(7, "S"), c(7, "H"), c(7, "D")]).ok).toBe(true);
    expect(arrangeGroup([c(7, "S"), c(7, "H"), c(7, "D"), c(7, "C")]).ok).toBe(true);
  });
  it("rejects duplicate suits in a set and sets over 4", () => {
    expect(arrangeGroup([c(7, "S"), c(7, "S"), c(7, "D")]).ok).toBe(false);
    expect(arrangeGroup([c(7, "S"), c(7, "H"), c(7, "D"), c(7, "C"), J()]).ok).toBe(false);
  });
  it("accepts runs in one suit, in any selection order", () => {
    const r = arrangeGroup([c(11, "H"), c(9, "H"), c(10, "H")]);
    expect(r.ok && r.value.cards.map((x) => x.rank)).toEqual([9, 10, 11]);
  });
  it("rejects gaps, mixed suits and short melds", () => {
    expect(arrangeGroup([c(9, "H"), c(10, "H"), c(12, "H")]).ok).toBe(false);
    expect(arrangeGroup([c(9, "H"), c(10, "S"), c(11, "H")]).ok).toBe(false);
    expect(arrangeGroup([c(9, "H"), c(10, "H")]).ok).toBe(false);
  });
  it("ace works low (A-2-3) and high (Q-K-A) but not around the corner", () => {
    expect(arrangeGroup([c(1, "S"), c(2, "S"), c(3, "S")]).ok).toBe(true);
    const high = arrangeGroup([c(12, "S"), c(13, "S"), c(1, "S")]);
    expect(high.ok && high.value.cards.map((x) => x.rank)).toEqual([12, 13, 14]);
    expect(arrangeGroup([c(13, "S"), c(1, "S"), c(2, "S")]).ok).toBe(false);
  });
  it("allows a full 13-card run", () => {
    const run = Array.from({ length: 13 }, (_, i) => c(i + 1, "D"));
    expect(arrangeGroup(run).ok).toBe(true);
  });
  it("joker fills a gap, extends an end, and completes a short set; only one allowed", () => {
    const gap = arrangeGroup([c(5, "C"), J(), c(7, "C")]);
    expect(gap.ok && gap.value.cards.map((x) => x.rank)).toEqual([5, 6, 7]);
    const end = arrangeGroup([c(5, "C"), c(6, "C"), J()]);
    expect(end.ok && end.value.cards.map((x) => x.rank)).toEqual([5, 6, 7]);
    const low = arrangeGroup([c(5, "C"), c(6, "C"), J()], false);
    expect(low.ok && low.value.cards.map((x) => x.rank)).toEqual([4, 5, 6]);
    expect(arrangeGroup([c(9, "S"), c(9, "H"), J()]).ok).toBe(true);
    expect(arrangeGroup([c(9, "S"), J(), J()]).ok).toBe(false);
    expect(arrangeGroup([c(5, "C"), c(6, "C"), J(), J()]).ok).toBe(false);
  });
  it("matches the rules example: 7♥7♠7♦ + J♥Q♥K♥ = 51", () => {
    const total =
      meldPoints(group(c(7, "H"), c(7, "S"), c(7, "D"))) + meldPoints(group(c(11, "H"), c(12, "H"), c(13, "H")));
    expect(total).toBe(51);
  });
});

describe("tryAdd", () => {
  const mk = (cards: Card[]): Meld => ({ ...group(...cards), id: 1, owner: 1 });
  it("adds the 4th suit to a set but not a repeat or other rank", () => {
    const m = mk([c(7, "S"), c(7, "H"), c(7, "D")]);
    expect(tryAdd(m, c(7, "C")).ok).toBe(true);
    expect(tryAdd(m, c(7, "S")).ok).toBe(false);
    expect(tryAdd(m, c(8, "C")).ok).toBe(false);
  });
  it("rejects a 5th card in a set", () => {
    const m = mk([c(7, "S"), c(7, "H"), c(7, "D"), c(7, "C")]);
    expect(tryAdd(m, J()).ok).toBe(false);
  });
  it("extends runs at either end, including ace high/low", () => {
    const m = mk([c(5, "H"), c(6, "H"), c(7, "H")]);
    expect(tryAdd(m, c(8, "H")).ok).toBe(true);
    expect(tryAdd(m, c(4, "H")).ok).toBe(true);
    expect(tryAdd(m, c(9, "H")).ok).toBe(false);
    expect(tryAdd(m, c(8, "S")).ok).toBe(false);
    const hi = mk([c(11, "S"), c(12, "S"), c(13, "S")]);
    const r = tryAdd(hi, c(1, "S"));
    expect(r.ok && r.value.cards.map((x) => x.rank)).toEqual([11, 12, 13, 14]);
    const lo = mk([c(2, "S"), c(3, "S"), c(4, "S")]);
    const r2 = tryAdd(lo, c(1, "S"));
    expect(r2.ok && r2.value.cards[0].rank).toBe(1);
  });
  it("one joker per meld", () => {
    const m = mk([c(5, "H"), c(6, "H"), J()]);
    expect(tryAdd(m, J()).ok).toBe(false);
  });
});

describe("solver", () => {
  it("finds the best combination of melds", () => {
    const hand = [
      c(10, "S"), c(10, "H"), c(10, "D"),
      c(11, "C"), c(12, "C"), c(13, "C"),
      c(2, "H"), c(5, "D"),
    ];
    const sol = solveMelds(hand, { maxCards: 7 });
    expect(sol?.points).toBe(60);
    expect(sol?.groups).toHaveLength(2);
  });
  it("respects the keep-one-card limit", () => {
    const hand = [c(10, "S"), c(10, "H"), c(10, "D")];
    expect(solveMelds(hand, { maxCards: 2 })).toBeNull();
    expect(solveMelds(hand, { maxCards: 3 })?.points).toBe(30);
  });
  it("can use two copies of the same card (two decks) in two melds", () => {
    const hand = [c(5, "H"), c(5, "H"), c(6, "H"), c(6, "H"), c(7, "H"), c(7, "H"), c(1, "C")];
    const sol = solveMelds(hand, { maxCards: 6 });
    expect(sol?.points).toBe(36);
    expect(sol?.groups).toHaveLength(2);
  });
  it("includes a required card", () => {
    const need = c(9, "D");
    const hand = [c(8, "D"), c(10, "D"), need, c(3, "S"), c(3, "H"), c(3, "C")];
    const sol = solveMelds(hand, { maxCards: 5, mustUse: need });
    expect(sol?.groups.some((g) => g.cardIds.includes(need.id))).toBe(true);
  });
  it("returns null if the required card can't be used", () => {
    const need = c(9, "D");
    expect(solveMelds([c(8, "S"), c(10, "S"), c(11, "S"), need], { maxCards: 3, mustUse: need })).toBeNull();
  });
  it("uses a joker to bridge a gap", () => {
    const sol = solveMelds([c(5, "S"), c(7, "S"), J(), c(2, "H")], { maxCards: 3 });
    expect(sol?.points).toBe(18);
  });
});

describe("lobby & dealing", () => {
  it("fills seats and starts when full", () => {
    let s = createLobby("Ann", "a", 3);
    expect(canStart(s)).toBe(false);
    const j = joinSeat(s, "Bob", "b");
    expect(j.ok).toBe(true);
    if (j.ok) s = j.value.state;
    const b = setSeatKind(s, 2, "bot");
    expect(b.ok).toBe(true);
    if (b.ok) s = b.value;
    expect(canStart(s)).toBe(true);
    const started = startMatch(s, seededRng(7));
    expect(started.ok).toBe(true);
  });
  it("deals 14 cards, 15 to the first player, rest to the stock", () => {
    const lobby = createLobby("Ann", "a", 4);
    let s = lobby;
    for (const i of [1, 2, 3]) {
      const r = setSeatKind(s, i, "bot");
      if (r.ok) s = r.value;
    }
    const r = startMatch(s, seededRng(3));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const st = r.value;
    const sizes = st.hands.map((h) => h.length).sort();
    expect(sizes).toEqual([14, 14, 14, 15]);
    expect(st.hands[st.current]).toHaveLength(15);
    expect(st.stock.length).toBe(106 - 57);
    expect(st.phase).toBe("play");
  });
  it("refuses a join once the game is full or started", () => {
    const s = createLobby("Ann", "a", 2);
    const j = joinSeat(s, "Bob", "b");
    expect(j.ok).toBe(true);
    if (j.ok) expect(joinSeat(j.value.state, "Cy", "c").ok).toBe(false);
  });
});

describe("turn rules", () => {
  const opener = () => [
    c(10, "S"), c(10, "H"), c(10, "D"),
    c(11, "C"), c(12, "C"), c(13, "C"),
    c(5, "D"), c(2, "S"),
  ];

  it("blocks an opening meld under 51 and allows 51+", () => {
    const hand = [c(2, "S"), c(2, "H"), c(2, "D"), c(9, "C"), c(4, "D")];
    const s = playState(hand);
    const low = applyAction(s, 0, { type: "meld", groups: [{ cardIds: hand.slice(0, 3).map((x) => x.id) }] });
    expect(low.ok).toBe(false);

    const h2 = opener();
    const s2 = playState(h2);
    const res = applyAction(s2, 0, {
      type: "meld",
      groups: [
        { cardIds: h2.slice(0, 3).map((x) => x.id) },
        { cardIds: h2.slice(3, 6).map((x) => x.id) },
      ],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.opened[0]).toBe(true);
      expect(res.value.melds).toHaveLength(2);
      expect(res.value.hands[0]).toHaveLength(2);
    }
  });

  it("can't meld every card — one must be kept to discard", () => {
    const hand = [c(10, "S"), c(10, "H"), c(10, "D")];
    const s = playState(hand, { opened: [true, false] });
    const r = applyAction(s, 0, { type: "meld", groups: [{ cardIds: hand.map((x) => x.id) }] });
    expect(r.ok).toBe(false);
  });

  it("can't add before opening, but can after", () => {
    const h = [c(8, "H"), c(3, "S"), c(4, "S")];
    const table = { ...group(c(5, "H"), c(6, "H"), c(7, "H")), id: 50, owner: 1 };
    const s = playState(h, { melds: [table] });
    expect(applyAction(s, 0, { type: "add", meldId: 50, cardId: h[0].id }).ok).toBe(false);
    s.opened[0] = true;
    const r = applyAction(s, 0, { type: "add", meldId: 50, cardId: h[0].id });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.melds[0].cards).toHaveLength(4);
      expect(r.value.turn.addedToOthers).toBe(true);
    }
  });

  it("only the current player may act", () => {
    const h = [c(2, "S"), c(3, "S")];
    expect(applyAction(playState(h), 1, { type: "discard", cardId: h[0].id }).ok).toBe(false);
  });

  it("discard passes the turn", () => {
    const h = [c(2, "S"), c(3, "S"), c(9, "H")];
    const r = applyAction(playState(h), 0, { type: "discard", cardId: h[0].id });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.current).toBe(1);
      expect(r.value.phase).toBe("draw");
      expect(r.value.discard[r.value.discard.length - 1].id).toBe(h[0].id);
    }
  });

  it("discard pile card can only be taken if usable, and must then be melded", () => {
    const useless = c(2, "S");
    const s = playState([c(9, "H")], { phase: "draw", current: 0, opened: [true, true], discard: [useless] });
    expect(canUseDiscard(s, 0)).toBe(false);
    expect(applyAction(s, 0, { type: "draw", from: "discard" }).ok).toBe(false);

    const five = c(5, "H");
    const s2 = playState([c(6, "H"), c(7, "H"), c(1, "C")], { phase: "draw", current: 0, opened: [true, true], discard: [five] });
    expect(canUseDiscard(s2, 0)).toBe(true);
    const took = applyAction(s2, 0, { type: "draw", from: "discard" });
    expect(took.ok).toBe(true);
    if (!took.ok) return;
    // can't discard around it
    const bad = applyAction(took.value, 0, { type: "discard", cardId: s2.hands[0][2].id });
    expect(bad.ok).toBe(false);
    // melding it clears the obligation
    const hand = took.value.hands[0];
    const run = hand.filter((x) => x.suit === "H").map((x) => x.id);
    const melded = applyAction(took.value, 0, { type: "meld", groups: [{ cardIds: run }] });
    expect(melded.ok).toBe(true);
    if (melded.ok) {
      const rest = melded.value.hands[0][0];
      expect(applyAction(melded.value, 0, { type: "discard", cardId: rest.id }).ok).toBe(true);
    }
  });

  it("an unopened player can't take a discard unless it gets them to 51", () => {
    const five = c(5, "H");
    const s = playState([c(6, "H"), c(7, "H"), c(1, "C"), c(2, "C")], { phase: "draw", current: 0, discard: [five] });
    expect(canUseDiscard(s, 0)).toBe(false); // 5-6-7 is only 18
  });

  it("undo restores the hand and table to the start of the play phase", () => {
    const h = opener();
    const s = playState(h);
    const m = applyAction(s, 0, { type: "meld", groups: [{ cardIds: h.slice(0, 3).map((x) => x.id) }, { cardIds: h.slice(3, 6).map((x) => x.id) }] });
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    const u = applyAction(m.value, 0, { type: "undo" });
    expect(u.ok).toBe(true);
    if (u.ok) {
      expect(u.value.hands[0]).toHaveLength(8);
      expect(u.value.melds).toHaveLength(0);
      expect(u.value.opened[0]).toBe(false);
    }
  });
});

describe("scoring", () => {
  // Seat 0 holds 12 cards... we shape a hand so one meld + discard goes out.
  function goingOut(openedBefore: boolean, addToOther = false) {
    const six = [c(10, "S"), c(10, "H"), c(10, "D"), c(11, "C"), c(12, "C"), c(13, "C")];
    const extra = c(4, "S");
    const hand = [...six, extra];
    const s = playState(hand, { opened: [openedBefore, openedBefore] });
    s.hands[1] = [c(2, "S"), c(9, "S"), c(12, "H")]; // 21 points
    if (addToOther) {
      s.melds = [{ ...group(c(5, "H"), c(6, "H"), c(7, "H")), id: 70, owner: 1 }];
      s.hands[0] = [...six, c(8, "H"), extra];
      s.opened = [true, true];
    }
    return { s, six, extra };
  }

  it("going out gives -10 and losers score their cards", () => {
    const { s, six, extra } = goingOut(true);
    s.turn.openedThisTurn = false;
    const m = applyAction(s, 0, { type: "meld", groups: [{ cardIds: six.slice(0, 3).map((x) => x.id) }, { cardIds: six.slice(3).map((x) => x.id) }] });
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    const out = applyAction(m.value, 0, { type: "discard", cardId: extra.id });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.value.phase).toBe("roundOver");
    expect(out.value.scores).toEqual([-10, 21]);
  });

  it("going out in one go is no longer special: still -10, losers not doubled", () => {
    const { s, six, extra } = goingOut(false);
    const m = applyAction(s, 0, { type: "meld", groups: [{ cardIds: six.slice(0, 3).map((x) => x.id) }, { cardIds: six.slice(3).map((x) => x.id) }] });
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    const out = applyAction(m.value, 0, { type: "discard", cardId: extra.id });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.value.scores).toEqual([-10, 21]);
  });

  it("a hidden joker costs 25 to the loser, a shown one only 5", () => {
    for (const show of [false, true]) {
      const { s, six, extra } = goingOut(true);
      const joker = J();
      s.hands[1] = [c(2, "S"), joker];
      let st = s;
      if (show) {
        // shown on someone else's turn — that's allowed
        const r = applyAction(st, 1, { type: "showJoker", cardId: joker.id });
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        st = r.value;
        expect(st.log[st.log.length - 1]).toMatch(/showed a joker/);
      }
      const m = applyAction(st, 0, { type: "meld", groups: [{ cardIds: six.slice(0, 3).map((x) => x.id) }, { cardIds: six.slice(3).map((x) => x.id) }] });
      if (!m.ok) throw new Error(m.error);
      const out = applyAction(m.value, 0, { type: "discard", cardId: extra.id });
      if (!out.ok) throw new Error(out.error);
      expect(out.value.scores).toEqual([-10, show ? 7 : 27]);
      expect(out.value.result?.shownJokers).toEqual(show ? [joker.id] : []);
    }
  });

  it("match ends when someone reaches 201; lowest score wins", () => {
    const { s, six, extra } = goingOut(true);
    s.turn.openedThisTurn = false;
    s.scores = [100, 190];
    const m = applyAction(s, 0, { type: "meld", groups: [{ cardIds: six.slice(0, 3).map((x) => x.id) }, { cardIds: six.slice(3).map((x) => x.id) }] });
    if (!m.ok) throw new Error(m.error);
    const out = applyAction(m.value, 0, { type: "discard", cardId: extra.id });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.value.phase).toBe("matchOver");
    expect(out.value.matchWinners).toEqual([0]);
    const again = applyAction(out.value, 0, { type: "newMatch" }, seededRng(9));
    expect(again.ok && again.value.scores).toEqual([0, 0]);
  });
});

describe("showing jokers", () => {
  it("only a joker you hold can be shown, and only once", () => {
    const joker = J();
    const s = playState([c(3, "S"), joker, c(9, "D")]);
    expect(applyAction(s, 0, { type: "showJoker", cardId: s.hands[0][0].id }).ok).toBe(false);
    expect(applyAction(s, 1, { type: "showJoker", cardId: joker.id }).ok).toBe(false);
    const once = applyAction(s, 0, { type: "showJoker", cardId: joker.id });
    expect(once.ok && once.value.shownJokers).toEqual([joker.id]);
    if (once.ok) expect(applyAction(once.value, 0, { type: "showJoker", cardId: joker.id }).ok).toBe(false);
  });

  it("shown jokers are forgotten at the next deal", () => {
    const joker = J();
    const s = playState([joker, c(9, "D")], { phase: "roundOver" });
    s.shownJokers = [joker.id];
    const next = applyAction(s, 0, { type: "nextRound" }, seededRng(4));
    expect(next.ok && next.value.shownJokers).toEqual([]);
  });

  it("a joker swapped off the table is hidden again for its new owner", () => {
    const joker = J();
    const s = playState([c(7, "C"), c(7, "H"), c(8, "H"), c(9, "H"), c(2, "S")], { opened: [true, true] });
    s.melds = [{ ...group(c(7, "S"), c(7, "D"), joker), id: 50, owner: 1 }];
    s.shownJokers = [joker.id];
    const seven = s.hands[0][0];
    const r = applyAction(s, 0, { type: "swapJoker", meldId: 50, cardId: seven.id });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.shownJokers).toEqual([]);
  });
});

describe("cards that fit the table can't be discarded", () => {
  const withSet = (hand: Card[]) => {
    const s = playState(hand, { opened: [false, true] });
    s.melds = [{ ...group(c(7, "S"), c(7, "H"), c(7, "D")), id: 40, owner: 1 }];
    return s;
  };

  it("the 4th card of a set of 3 is blocked", () => {
    const s = withSet([c(7, "C"), c(2, "S"), c(9, "D")]);
    const r = applyAction(s, 0, { type: "discard", cardId: s.hands[0][0].id });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/7♣ fits .*set of 7s/);
    expect(discardBlockReason(s, 0, s.hands[0][1].id)).toBeNull();
    expect(applyAction(s, 0, { type: "discard", cardId: s.hands[0][1].id }).ok).toBe(true);
  });

  it("a card that extends a run is blocked too", () => {
    const s = playState([c(8, "H"), c(4, "H"), c(2, "S")], { opened: [false, true] });
    s.melds = [{ ...group(c(5, "H"), c(6, "H"), c(7, "H")), id: 41, owner: 1 }];
    expect(discardBlockReason(s, 0, s.hands[0][0].id)).toMatch(/run/);
    expect(discardBlockReason(s, 0, s.hands[0][1].id)).toMatch(/run/);
    expect(discardBlockReason(s, 0, s.hands[0][2].id)).toBeNull();
  });

  it("a full set of 4 blocks nothing", () => {
    const s = playState([c(7, "C"), c(2, "S")], { opened: [false, true] });
    s.melds = [{ ...group(c(7, "S"), c(7, "H"), c(7, "D"), c(7, "C")), id: 42, owner: 1 }];
    expect(discardBlockReason(s, 0, s.hands[0][0].id)).toBeNull();
  });

  it("nobody is ever stuck: last card, or every card fits", () => {
    const last = withSet([c(7, "C")]);
    expect(discardBlockReason(last, 0, last.hands[0][0].id)).toBeNull();
    const allFit = withSet([c(7, "C"), c(7, "C"), J()]);
    expect(discardBlockReason(allFit, 0, allFit.hands[0][0].id)).toBeNull();
  });

  it("the computer never tries to discard a blocked card", () => {
    const s = withSet([c(7, "C"), c(13, "S"), c(2, "D"), c(5, "C")]);
    s.current = 0;
    const a = botStep(s, 0);
    expect(a.type).toBe("discard");
    if (a.type === "discard") expect(a.cardId).not.toBe(s.hands[0][0].id);
  });
});

describe("chat", () => {
  it("players can chat; text is trimmed and capped; old messages roll off", () => {
    let s = createLobby("Ann", "a", 2);
    const first = addChat(s, 0, "  yalla   habibi ", 1000);
    expect(first.ok && first.value.chat).toEqual([{ id: 1, seat: 0, text: "yalla habibi", at: 1000 }]);
    expect(addChat(s, 0, "   ").ok).toBe(false);
    expect(addChat(s, 1, "hi").ok).toBe(false); // open seat
    for (let i = 0; i < CHAT_LIMIT + 5; i++) {
      const r = addChat(s, 0, "x".repeat(500));
      if (!r.ok) throw new Error(r.error);
      s = r.value;
    }
    expect(s.chat).toHaveLength(CHAT_LIMIT);
    expect(s.chat![0].text).toHaveLength(200);
    expect(s.chat![CHAT_LIMIT - 1].id).toBe(CHAT_LIMIT + 5);
  });
});

describe("computer player", () => {
  function simulate(seats: number, seed: number, maxRounds: number) {
    let s = createLobby("Bot0", "x", seats);
    s.seats[0] = { kind: "bot", name: "Bot0" };
    for (let i = 1; i < seats; i++) {
      const r = setSeatKind(s, i, "bot");
      if (!r.ok) throw new Error(r.error);
      s = r.value;
    }
    const rng = seededRng(seed);
    const started = startMatch(s, rng);
    if (!started.ok) throw new Error(started.error);
    s = started.value;

    let steps = 0;
    let stepsThisRound = 0;
    let rounds = 0;
    while (s.phase !== "matchOver") {
      if (s.phase === "roundOver") {
        rounds++;
        if (rounds >= maxRounds) break;
        stepsThisRound = 0;
        const next = applyAction(s, 0, { type: "nextRound" }, rng);
        if (!next.ok) throw new Error(next.error);
        s = next.value;
        continue;
      }
      const action = botStep(s, s.current);
      const res = applyAction(s, s.current, action, rng);
      if (!res.ok) throw new Error(`seed ${seed} step ${steps}: ${res.error} for ${JSON.stringify(action)}`);
      s = res.value;
      // conservation of cards: 106 in the shoe, wherever they are
      const total =
        s.hands.reduce((n, h) => n + h.length, 0) +
        s.stock.length +
        s.discard.length +
        s.melds.reduce((n, m) => n + m.cards.length, 0);
      expect(total).toBe(106);
      steps++;
      if (++stepsThisRound > 1500) throw new Error(`seed ${seed}: round ${s.round} never ended`);
    }
    return { rounds, state: s };
  }

  it("two bots play many full rounds without an illegal move or a stuck round", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { rounds } = simulate(2, seed, 12);
      expect(rounds).toBeGreaterThan(0);
    }
  });
  it("a bot shows a joker as soon as it can", () => {
    const joker = J();
    const s = playState([c(2, "S"), joker, c(9, "D")], { phase: "draw" });
    expect(botStep(s, 0)).toEqual({ type: "showJoker", cardId: joker.id });
    s.shownJokers = [joker.id];
    expect(botStep(s, 0).type).toBe("draw");
  });
  it("three and four bots finish rounds too", () => {
    for (let seed = 20; seed <= 25; seed++) simulate(3, seed, 8);
    for (let seed = 30; seed <= 35; seed++) simulate(4, seed, 8);
  });
  it("a match can be ended early between rounds; lowest score wins", () => {
    const { state } = simulate(2, 3, 1);
    expect(state.phase).toBe("roundOver");
    const ended = applyAction(state, 0, { type: "endMatch" });
    expect(ended.ok).toBe(true);
    if (ended.ok) {
      expect(ended.value.phase).toBe("matchOver");
      const low = Math.min(...ended.value.scores);
      expect(ended.value.matchWinners.every((i) => ended.value.scores[i] === low)).toBe(true);
    }
  });
});

describe("hand arrangement", () => {
  const hand = [c(5, "S"), c(6, "H"), c(7, "D"), c(8, "C")];
  const ids = hand.map((x) => x.id);

  it("orders cards by the player's list, appending new cards and ignoring gone ones", () => {
    const [a, b, cc, d] = ids;
    expect(orderHand(hand, [d, b, 99999]).map((x) => x.id)).toEqual([d, b, a, cc]);
    expect(orderHand(hand, []).map((x) => x.id)).toEqual(ids);
  });
  it("moveCard puts a card in the target's slot and shifts the rest", () => {
    const [a, b, cc, d] = ids;
    expect(moveCard(ids, a, cc)).toEqual([b, cc, a, d]);
    expect(moveCard(ids, d, a)).toEqual([d, a, b, cc]);
    expect(moveCard(ids, a, a)).toEqual(ids);
    expect(moveCard(ids, a, 424242)).toEqual(ids);
  });
  it("shiftCard nudges one place among visible cards and stops at the ends", () => {
    const [a, b, cc, d] = ids;
    expect(shiftCard(ids, ids, b, 1)).toEqual([a, cc, b, d]);
    expect(shiftCard(ids, ids, b, -1)).toEqual([b, a, cc, d]);
    expect(shiftCard(ids, ids, a, -1)).toEqual(ids);
    expect(shiftCard(ids, ids, d, 1)).toEqual(ids);
    // a hidden (staged) card in between is skipped
    expect(shiftCard(ids, [a, cc, d], a, 1)).toEqual([b, cc, a, d]);
  });
});

describe("swapping a joker", () => {
  const jokerSet = () => ({ ...group(c(1, "S"), c(1, "D"), c(1, "C"), J()), id: 60, owner: 1 });
  const jokerRun = () => ({ ...group(c(5, "H"), J(), c(7, "H")), id: 61, owner: 1 });

  it("trySwapJoker: the card must be the one the joker stands in for", () => {
    const set = jokerSet();
    const ok = trySwapJoker(set, c(1, "H"));
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.joker.suit).toBe("J");
      expect(ok.value.meld.cards.every((m) => m.suit !== null)).toBe(true);
      expect(ok.value.meld.cards).toHaveLength(4);
    }
    expect(trySwapJoker(set, c(1, "S")).ok).toBe(false); // suit already there
    expect(trySwapJoker(set, c(2, "H")).ok).toBe(false); // wrong rank

    const run = jokerRun();
    expect(trySwapJoker(run, c(6, "H")).ok).toBe(true);
    expect(trySwapJoker(run, c(6, "S")).ok).toBe(false);
    expect(trySwapJoker(run, c(8, "H")).ok).toBe(false);
    expect(trySwapJoker(run, J()).ok).toBe(false);
    expect(trySwapJoker({ ...group(c(5, "H"), c(6, "H"), c(7, "H")), id: 9, owner: 1 }, c(8, "H")).ok).toBe(false);
  });

  it("a set with two real cards and a joker accepts either missing suit", () => {
    const m = { ...group(c(9, "S"), c(9, "D"), J()), id: 62, owner: 1 };
    expect(trySwapJoker(m, c(9, "H")).ok).toBe(true);
    expect(trySwapJoker(m, c(9, "C")).ok).toBe(true);
    expect(trySwapJoker(m, c(9, "S")).ok).toBe(false);
  });

  it("an ace can replace a joker standing at the high or low end of a run", () => {
    const hi = { ...group(c(12, "C"), c(13, "C"), J()), id: 63, owner: 1 };
    expect(hi.cards[2].rank).toBe(14);
    expect(trySwapJoker(hi, c(1, "C")).ok).toBe(true);
    const lo = { ...group(c(2, "C"), c(3, "C"), J()), id: 64, owner: 1 };
    expect(lo.cards.map((x) => x.rank)).toEqual([2, 3, 4]); // joker extends high by default
    const lo2 = { ...(arrangeGroup([c(2, "C"), c(3, "C"), J()], false) as any).value, id: 65, owner: 1 };
    expect(lo2.cards[0].rank).toBe(1);
    expect(trySwapJoker(lo2, c(1, "C")).ok).toBe(true);
  });

  function swapState(hand: Card[], opened = true) {
    const meld = jokerSet();
    const s = playState(hand, { melds: [meld], opened: [opened, true] });
    s.turn.startMelds = JSON.parse(JSON.stringify([meld]));
    return { s, meld, ace: hand.find((x) => x.rank === 1 && x.suit === "H")! };
  }

  it("swap puts the card on the table, gives you the joker, and the joker must be used", () => {
    const hand = [c(1, "H"), c(2, "D"), c(2, "H"), c(9, "C")];
    const { s, ace } = swapState(hand);
    const r = applyAction(s, 0, { type: "swapJoker", meldId: 60, cardId: ace.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const st = r.value;
    expect(st.hands[0].some((x) => x.suit === "J")).toBe(true);
    expect(st.hands[0].some((x) => x.id === ace.id)).toBe(false);
    expect(st.melds[0].cards.some((m) => m.card.id === ace.id)).toBe(true);
    expect(st.turn.addedToOthers).toBe(true); // it was someone else's meld

    // can't just discard something else and keep the joker
    const nine = st.hands[0].find((x) => x.rank === 9)!;
    expect(applyAction(st, 0, { type: "discard", cardId: nine.id }).ok).toBe(false);

    // use the joker: set of 2s with the joker, keep the 9 to discard
    const twos = st.hands[0].filter((x) => x.rank === 2 || x.suit === "J").map((x) => x.id);
    const melded = applyAction(st, 0, { type: "meld", groups: [{ cardIds: twos }] });
    expect(melded.ok).toBe(true);
    if (melded.ok) expect(applyAction(melded.value, 0, { type: "discard", cardId: nine.id }).ok).toBe(true);
  });

  it("is refused before you've opened, or if you couldn't use the joker", () => {
    const { s, ace } = swapState([c(1, "H"), c(2, "D"), c(2, "H"), c(9, "C")], false);
    expect(applyAction(s, 0, { type: "swapJoker", meldId: 60, cardId: ace.id }).ok).toBe(false);

    const stuck = swapState([c(1, "H"), c(9, "C")]);
    const r = applyAction(stuck.s, 0, { type: "swapJoker", meldId: 60, cardId: stuck.ace.id });
    expect(r.ok).toBe(false);
  });

  it("undo takes a swap back", () => {
    const hand = [c(1, "H"), c(2, "D"), c(2, "H"), c(9, "C")];
    const { s, ace } = swapState(hand);
    const r = applyAction(s, 0, { type: "swapJoker", meldId: 60, cardId: ace.id });
    if (!r.ok) throw new Error(r.error);
    const u = applyAction(r.value, 0, { type: "undo" });
    expect(u.ok).toBe(true);
    if (u.ok) {
      expect(u.value.hands[0].map((x) => x.id).sort()).toEqual(hand.map((x) => x.id).sort());
      expect(u.value.melds[0].cards.some((m) => m.card.suit === "J")).toBe(true);
      expect(u.value.turn.takenJoker).toBeNull();
    }
  });
});

describe("bot and jokers", () => {
  it("holds a joker instead of dumping it on a set that's already complete", () => {
    const set = { ...group(c(7, "S"), c(7, "H"), c(7, "D")), id: 70, owner: 1 };
    const hand = [J(), c(3, "S"), c(9, "H"), c(12, "C"), c(5, "D")];
    const s = playState(hand, { melds: [set], opened: [true, true] });
    s.shownJokers = [hand[0].id]; // already shown, so the bot gets on with its turn
    const a = botStep(s, 0);
    expect(a.type).toBe("discard");
    if (a.type === "discard") expect(hand.find((x) => x.id === a.cardId)?.suit).not.toBe("J");
  });

  it("will play the joker when it is the way out", () => {
    const set = { ...group(c(7, "S"), c(7, "H"), c(7, "D")), id: 70, owner: 1 };
    const hand = [J(), c(3, "S")];
    const s = playState(hand, { melds: [set], opened: [true, true] });
    s.shownJokers = [hand[0].id];
    const a = botStep(s, 0);
    expect(a.type).toBe("add");
  });

  it("swaps a real card for a joker on the table when it can use the joker", () => {
    const meld = { ...group(c(1, "S"), c(1, "D"), c(1, "C"), J()), id: 60, owner: 1 };
    const hand = [c(1, "H"), c(2, "D"), c(2, "H"), c(9, "C")];
    const s = playState(hand, { melds: [meld], opened: [true, true] });
    const a = botStep(s, 0);
    expect(a.type).toBe("swapJoker");
  });
});

describe("UI support in the engine", () => {
  it("remembers which card was just drawn, and logs discards", () => {
    const s = playState([c(9, "H")], { phase: "draw", current: 0, opened: [true, true] });
    const r = applyAction(s, 0, { type: "draw", from: "stock" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const drawn = r.value.hands[0].find((x) => x.id === r.value.turn.drawnCard);
    expect(drawn).toBeDefined();
    const d = applyAction(r.value, 0, { type: "discard", cardId: r.value.hands[0][0].id });
    expect(d.ok && d.value.log.some((l) => /discarded the 9♥/.test(l))).toBe(true);
    if (d.ok) expect(d.value.turn.drawnCard).toBeNull();
  });
  it("groupCards pulls selected cards together at the first one's position", () => {
    expect(groupCards([1, 2, 3, 4, 5, 6], [5, 2])).toEqual([1, 2, 5, 3, 4, 6]);
    expect(groupCards([1, 2, 3, 4], [4, 3, 1])).toEqual([1, 3, 4, 2]);
    expect(groupCards([1, 2, 3], [9])).toEqual([1, 2, 3]);
  });
});
