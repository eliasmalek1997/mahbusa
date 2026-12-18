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

/**
 * Pull the given cards together (in their current order) at the position of
 * the first of them, so a player can line up cards they plan to meld.
 */
export function groupCards(order: number[], ids: number[]): number[] {
  const pick = new Set(ids);
  const first = order.findIndex((id) => pick.has(id));
  if (first === -1) return order;
  const group = order.filter((id) => pick.has(id));
  const rest = order.filter((id) => !pick.has(id));
  const before = order.slice(0, first).filter((id) => !pick.has(id)).length;
  return [...rest.slice(0, before), ...group, ...rest.slice(before)];
}

/** Nudge `id` one place left or right among the cards that are visible. */
export function shiftCard(order: number[], visible: number[], id: number, dir: -1 | 1): number[] {
  const at = visible.indexOf(id);
  const neighbour = visible[at + dir];
  if (at === -1 || neighbour === undefined) return order;
  return moveCard(order, id, neighbour);
}
