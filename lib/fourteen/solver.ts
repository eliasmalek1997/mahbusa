import { Card, MeldGroup, Suit } from "./types";
import { isJoker, rankValue, typeIndex } from "./cards";
import { arrangeGroup, meldPoints } from "./melds";

/**
 * Finds the highest-scoring way to lay down melds from a hand. Used by the
 * computer player and to check whether a discard-pile card can be put to use.
 */

interface Candidate {
  types: number[];      // natural card types needed (0..51)
  joker: boolean;
  size: number;
  points: number;
  jokerHigh?: boolean;  // for runs where the joker extends an end
}

function buildCandidates(counts: number[], jokers: number): Candidate[] {
  const out: Candidate[] = [];

  // Sets
  for (let rank = 1; rank <= 13; rank++) {
    const present: number[] = [];
    for (let s = 0; s < 4; s++) if (counts[s * 13 + rank - 1] > 0) present.push(s * 13 + rank - 1);
    const v = rankValue(rank);
    if (present.length >= 3) {
      const omit: (number | null)[] = present.length === 4 ? [null, ...present] : [null];
      for (const o of omit) {
        const types = o === null ? present : present.filter((t) => t !== o);
        if (types.length >= 3) out.push({ types, joker: false, size: types.length, points: types.length * v });
      }
    }
    if (present.length >= 2 && jokers > 0) {
      for (let i = 0; i < present.length; i++) {
        for (let j = i + 1; j < present.length; j++) {
          out.push({ types: [present[i], present[j]], joker: true, size: 3, points: 3 * v });
        }
      }
    }
  }

  // Runs
  for (let s = 0; s < 4; s++) {
    const typeAt = (p: number) => s * 13 + (p === 14 ? 0 : p - 1);
    for (let a = 1; a <= 14; a++) {
      for (let b = a + 2; b <= Math.min(14, a + 12); b++) {
        const types: number[] = [];
        let missing = -1;
        let missingCount = 0;
        let points = 0;
        for (let p = a; p <= b; p++) {
          points += rankValue(p);
          if (counts[typeAt(p)] > 0) types.push(typeAt(p));
          else {
            missingCount++;
            missing = p;
          }
        }
        if (missingCount === 0) out.push({ types, joker: false, size: b - a + 1, points });
        else if (missingCount === 1 && jokers > 0 && types.length >= 2) {
          out.push({
            types,
            joker: true,
            size: b - a + 1,
            points,
            jokerHigh: missing > a,
          });
        }
      }
    }
  }
  return out;
}

export interface Solution {
  points: number;
  groups: MeldGroup[];
}

interface Opts {
  maxCards: number;        // most cards that may leave the hand (hand size minus the discard)
  mustUse?: Card | null;   // a card (e.g. taken from the discard pile) that has to be included
}

const NODE_LIMIT = 150000;

export function solveMelds(hand: Card[], opts: Opts): Solution | null {
  const counts = new Array(52).fill(0);
  const pools: number[][] = Array.from({ length: 52 }, () => []);
  const jokerIds: number[] = [];
  for (const c of hand) {
    if (isJoker(c)) jokerIds.push(c.id);
    else {
      const t = typeIndex(c.suit as Suit, c.rank);
      counts[t]++;
      pools[t].push(c.id);
    }
  }
  const must = opts.mustUse ?? null;
  const mustType = must && !isJoker(must) ? typeIndex(must.suit as Suit, must.rank) : -1;
  const mustIsJoker = !!must && isJoker(must);
  // Make sure the required card is the first one handed out for its type.
  if (must && !mustIsJoker) {
    const pool = pools[mustType];
    const at = pool.indexOf(must.id);
    if (at > 0) [pool[0], pool[at]] = [pool[at], pool[0]];
  }
  if (must && mustIsJoker) {
    const at = jokerIds.indexOf(must.id);
    if (at > 0) [jokerIds[0], jokerIds[at]] = [jokerIds[at], jokerIds[0]];
  }

  const cands = buildCandidates(counts, jokerIds.length);
  const byLowest: number[][] = Array.from({ length: 52 }, () => []);
  cands.forEach((c, i) => byLowest[Math.min(...c.types)].push(i));

  const needFlag = !!must;
  const memo = new Map<string, { value: number; pick: number }>();
  let nodes = 0;
  const NEG = -1e9;

  const usesMust = (c: Candidate) => (mustIsJoker ? c.joker : mustType >= 0 && c.types.includes(mustType));

  function dfs(pos: number, jokersLeft: number, budget: number, flag: boolean): { value: number; pick: number } {
    while (pos < 52 && counts[pos] === 0) pos++;
    if (pos >= 52) return { value: needFlag && !flag ? NEG : 0, pick: -1 };
    const key = `${counts.join("")}|${jokersLeft}|${budget}|${flag ? 1 : 0}`;
    const hit = memo.get(key);
    if (hit) return hit;
    if (++nodes > NODE_LIMIT) return { value: needFlag && !flag ? NEG : 0, pick: -1 };

    // Option 1: this card stays unmelded.
    counts[pos]--;
    let bestVal = dfs(pos, jokersLeft, budget, flag).value;
    let bestPick = -1;
    counts[pos]++;

    // Option 2: use it in a meld whose lowest card type is this one.
    for (const i of byLowest[pos]) {
      const c = cands[i];
      if (c.size > budget || (c.joker && jokersLeft === 0)) continue;
      if (!c.types.every((t) => counts[t] > 0)) continue;
      // a type listed once per candidate; counts already checked > 0
      c.types.forEach((t) => counts[t]--);
      const sub = dfs(pos, jokersLeft - (c.joker ? 1 : 0), budget - c.size, flag || usesMust(c));
      c.types.forEach((t) => counts[t]++);
      if (sub.value > NEG / 2 && sub.value + c.points > bestVal) {
        bestVal = sub.value + c.points;
        bestPick = i;
      }
    }
    const res = { value: bestVal, pick: bestPick };
    memo.set(key, res);
    return res;
  }

  // Run once to fill the memo, then walk the best path to recover the melds.
  const start = dfs(0, jokerIds.length, opts.maxCards, false);
  if (start.value <= 0) return null;

  const picks: Candidate[] = [];
  let pos = 0;
  let jokersLeft = jokerIds.length;
  let budget = opts.maxCards;
  let flag = false;
  for (let guard = 0; guard < 200; guard++) {
    while (pos < 52 && counts[pos] === 0) pos++;
    if (pos >= 52) break;
    const key: string = `${counts.join("")}|${jokersLeft}|${budget}|${flag ? 1 : 0}`;
    const node: { value: number; pick: number } = memo.get(key) ?? dfs(pos, jokersLeft, budget, flag);
    if (node.pick === -1) {
      counts[pos]--;
    } else {
      const c: Candidate = cands[node.pick];
      c.types.forEach((t: number) => counts[t]--);
      jokersLeft -= c.joker ? 1 : 0;
      budget -= c.size;
      flag = flag || usesMust(c);
      picks.push(c);
    }
  }

  // Turn the chosen candidates into concrete card ids.
  const pool = pools.map((p) => p.slice());
  const jokerPool = jokerIds.slice();
  const byId = new Map(hand.map((c) => [c.id, c]));
  const groups: MeldGroup[] = [];
  let points = 0;
  for (const c of picks) {
    const ids = c.types.map((t) => pool[t].shift()!);
    if (c.joker) ids.push(jokerPool.shift()!);
    const group: MeldGroup = { cardIds: ids, jokerHigh: c.jokerHigh };
    const arranged = arrangeGroup(ids.map((id) => byId.get(id)!), c.jokerHigh ?? true);
    if (!arranged.ok) continue; // shouldn't happen
    points += meldPoints(arranged.value);
    groups.push(group);
  }
  if (groups.length === 0) return null;
  if (must && !groups.some((g) => g.cardIds.includes(must.id))) return null;
  return { points, groups };
}

