import type { Card, SeatIndex } from "@dinari/shared";

/**
 * Turn order for bidding and dealing: starts at the dealer's right, ends
 * with the dealer (same convention as every other game engine here).
 */
export function biddingOrder(dealer: SeatIndex): SeatIndex[] {
  return [1, 2, 3, 0].map((offset) => ((dealer + offset) % 4) as SeatIndex);
}

/**
 * Ashkal may only be called by the last two seats to act in bidding round 1
 * (the dealer and the seat right before them - i.e. positions 2 and 3 of the
 * 4-seat order), and never in round 2 - a deliberate v1 simplification of a
 * rule that's genuinely disputed between sources (see RULES.md "المزايدة").
 */
export function canCallAshkal(positionInOrder: number, round: 1 | 2): boolean {
  return round === 1 && positionInOrder >= 2;
}

/**
 * A "weak hand" (Kawesh/Kasho, see RULES.md "قواعد إضافية"): all 5 of the
 * initial bidding-phase cards are rank 7-9 (the always-zero-point ranks).
 * Lets the holder void the deal instead of bidding - round 1 only.
 */
export function isWeakHand(initialFiveCards: readonly Card[]): boolean {
  return initialFiveCards.length === 5 && initialFiveCards.every((c) => c.rank <= 9);
}
