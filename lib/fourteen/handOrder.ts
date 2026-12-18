import { Card } from "./types";

/**
 * A player's own arrangement of their hand: a list of card ids in the order
 * they want to see them. Cards that aren't in the list yet (newly drawn) are
 * appended at the end; ids that are no longer in the hand are ignored.
 */
export function orderHand(hand: Card[], order: number[]): Card[] {
  const byId = new Map(hand.map((c) => [c.id, c]));
  const seen = new Set<number>();
  const out: Card[] = [];
  for (const id of order) {
    const c = byId.get(id);
    if (c && !seen.has(id)) {
      out.push(c);
      seen.add(id);
    }
  }
  for (const c of hand) if (!seen.has(c.id)) out.push(c);
  return out;
}

/** Move `id` to the slot currently held by `targetId` (everything in between shifts over). */
export function moveCard(order: number[], id: number, targetId: number): number[] {
  const from = order.indexOf(id);
  const to = order.indexOf(targetId);
  if (from === -1 || to === -1 || from === to) return order;
  const next = order.slice();
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** Nudge `id` one place left or right among the cards that are visible. */
export function shiftCard(order: number[], visible: number[], id: number, dir: -1 | 1): number[] {
  const at = visible.indexOf(id);
  const neighbour = visible[at + dir];
  if (at === -1 || neighbour === undefined) return order;
  return moveCard(order, id, neighbour);
}
