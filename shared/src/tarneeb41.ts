import type { Card, Suit } from "./cards";
import type { SeatIndex } from "./table";

/**
 * Client-facing shape of a Tarneeb 41 game in progress. Sent personalised to
 * each player over the `hand` message (see messages.ts) - `myHand` is the
 * only field that differs between recipients, since card hands are private.
 * Mirrors the server-only `Tarneeb41Snapshot` in backend/src/games/tarneeb41.
 */
export type Tarneeb41Phase = "bidding" | "playing" | "hand_over" | "match_over";

export interface Tarneeb41SeatSummary {
  seat: SeatIndex;
  /** null until this seat has bid in the current hand. */
  bid: number | null;
  tricksWon: number;
  /** Cumulative score across the whole match. */
  score: number;
}

export interface Tarneeb41PlayedCard {
  seat: SeatIndex;
  card: Card;
}

export interface Tarneeb41View {
  phase: Tarneeb41Phase;
  dealer: SeatIndex;
  trump: Suit | null;
  /** The card the dealer revealed to set the trump. */
  revealedCard: Card | null;
  biddingOrder: SeatIndex[];
  /** Seat expected to bid next, or null outside the bidding phase. */
  nextToBid: SeatIndex | null;
  /** Seat expected to play next, or null outside the playing phase. */
  turnToPlay: SeatIndex | null;
  currentTrick: Tarneeb41PlayedCard[];
  seats: Tarneeb41SeatSummary[];
  winThreshold: number;
  winner: 0 | 1 | null;
  /** The receiving player's own seat and cards. */
  mySeat: SeatIndex;
  myHand: Card[];
  /** Cards `myHand` may legally play right now (empty unless it's my turn). */
  myLegalMoves: Card[];
}
