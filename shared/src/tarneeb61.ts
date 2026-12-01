import type { Card, Suit } from "./cards";
import type { SeatIndex } from "./table";

/**
 * Client-facing shape of a "classic" Tarneeb 61 deal in progress. Sent
 * personalised to each player over the `tarneeb61_state` message (see
 * messages.ts) - `myHand`, `myLegalMoves` and `myLegalBids` are the only
 * fields that differ between recipients. Mirrors the server-only
 * `Tarneeb61Snapshot` in backend/src/games/tarneeb61/engine.ts.
 */
export type Tarneeb61Phase = "bidding" | "naming_trump" | "playing" | "hand_over" | "match_over";
/** The two fixed partnerships - seats 0+2 and 1+3 (this game has no "no partnership" mode). */
export type Tarneeb61Team = 0 | 1;

export interface Tarneeb61PlayedCard {
  seat: SeatIndex;
  card: Card;
}

export interface Tarneeb61DealScore {
  team0Points: number;
  team1Points: number;
}

export interface Tarneeb61View {
  phase: Tarneeb61Phase;
  dealer: SeatIndex;
  biddingOrder: SeatIndex[];
  /** Seats that have permanently exited this deal's auction. */
  passed: Record<SeatIndex, boolean>;
  /** 0 until someone has bid. */
  highestBid: number;
  highestBidder: SeatIndex | null;
  nextToBid: SeatIndex | null;
  /** The sole remaining bidder once the auction ends - names trump next, then leads the first trick. */
  bidderSeat: SeatIndex | null;
  /** The winning bid (7-13). Null until the auction ends. */
  contract: number | null;
  trumpSuit: Suit | null;
  currentTrick: Tarneeb61PlayedCard[];
  turnToPlay: SeatIndex | null;
  tricksWonBySeat: Record<SeatIndex, number>;
  /** Cumulative match score per team - first to 61 wins. */
  scores: Record<Tarneeb61Team, number>;
  matchWinner: Tarneeb61Team | null;
  /** The just-finished deal's score breakdown, for display between hands. Null before the first deal finishes. */
  lastDealResult: Tarneeb61DealScore | null;
  /** The receiving player's own seat and cards. */
  mySeat: SeatIndex;
  myHand: Card[];
  /** Cards `myHand` may legally play right now (empty unless it's my turn to play). */
  myLegalMoves: Card[];
  /** True only when it's my turn to bid and the engine is in the bidding phase. */
  myTurnToBid: boolean;
  /** True only when I won the auction and must name trump now. */
  myTurnToNameTrump: boolean;
}
