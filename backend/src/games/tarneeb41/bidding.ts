import type { SeatIndex } from "@dinari/shared";

export const MIN_BID = 2;
export const MAX_BID = 10;
/** Total of the four bids must reach at least this to avoid a redeal. */
export const MIN_BID_SUM = 11;
/** Bids of 7 or higher score - and risk - double points (see RULES.md). */
export const DOUBLE_BID_THRESHOLD = 7;

export function isValidBidValue(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_BID && value <= MAX_BID;
}

/**
 * Turn order for both bidding and dealing: starts at the dealer's right,
 * ends with the dealer. `((dealer + offset) % 4)` for offsets 1,2,3,0.
 */
export function biddingOrder(dealer: SeatIndex): SeatIndex[] {
  return [1, 2, 3, 0].map((offset) => ((dealer + offset) % 4) as SeatIndex);
}

/** Points at stake for a given bid value (doubled from 7 upward). */
export function bidPointValue(bid: number): number {
  return bid >= DOUBLE_BID_THRESHOLD ? bid * 2 : bid;
}
