import type { SeatIndex } from "@dinari/shared";

export const MIN_BID = 7;
export const MAX_BID = 13;
/** A bid of 13 ("كبّوت") is a declaration to win every trick - see RULES.md "الاحتساب". */
export const KABOOT_BID = 13;

export function isValidBidValue(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_BID && value <= MAX_BID;
}

/**
 * Turn order for bidding and dealing: starts at the dealer's right, ends
 * with the dealer (same convention as every other game engine here).
 */
export function biddingOrder(dealer: SeatIndex): SeatIndex[] {
  return [1, 2, 3, 0].map((offset) => ((dealer + offset) % 4) as SeatIndex);
}
