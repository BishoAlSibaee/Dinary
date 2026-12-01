import type { Card, Suit } from "./cards";
import type { SeatIndex } from "./table";

/**
 * Client-facing shape of a Baloot deal in progress. Sent personalised to each
 * player over the `baloot_state` message (see messages.ts) - `myHand`,
 * `myLegalMoves`, `myLegalCalls` and `myLegalDoublingCalls` are the only
 * fields that differ between recipients. Mirrors the server-only
 * `BalootSnapshot` in backend/src/games/baloot/engine.ts.
 */
export type BalootPhase = "bidding" | "doubling" | "playing" | "hand_over" | "match_over";
export type BalootBidCall = "pass" | "hokum" | "sun" | "ashkal" | "kawesh";
export type BalootContract = "hokum" | "sun";
/** The two fixed partnerships - seats 0+2 and 1+3 (Baloot has no "no partnership" mode). */
export type BalootTeam = 0 | 1;
/** A call made during the post-bid doubling window - see RULES.md "الدبل". */
export type BalootDoublingCall = "double" | "triple" | "four" | "gahwa";
/** The doubling window's multiplier (1 = undoubled). */
export type BalootDoublingMultiplier = 1 | 2 | 3 | 4;

export interface BalootPlayedCard {
  seat: SeatIndex;
  card: Card;
}

export interface BalootDealScore {
  team0Points: number;
  team1Points: number;
  /** Which team won this deal's card-point contest - used by Gahwa to end the match immediately. */
  winningTeam: BalootTeam;
}

export interface BalootView {
  phase: BalootPhase;
  dealer: SeatIndex;
  biddingRound: 1 | 2;
  biddingOrder: SeatIndex[];
  nextToBid: SeatIndex | null;
  /** Calls made so far in the current bidding round only. */
  calls: Partial<Record<SeatIndex, BalootBidCall>>;
  contract: BalootContract | null;
  /** Display-only: the contract was bought via Ashkal rather than a plain Sun call - rules treat them identically. */
  wasAshkal: boolean;
  trumpSuit: Suit | null;
  buyerSeat: SeatIndex | null;
  /** Who physically holds the exposed card + 2 extra cards (the buyer, except under Ashkal - see RULES.md). */
  exposedCardRecipient: SeatIndex | null;
  /** Visible to everyone from the moment it's dealt, during bidding. */
  exposedCard: Card | null;
  /** The post-bid doubling window's current multiplier (1 = undoubled). */
  multiplier: BalootDoublingMultiplier;
  /** True once Gahwa has been called - this deal's winner takes the whole match immediately. */
  isGahwa: boolean;
  /** Only meaningful for a Hokum contract - whether the current Double/Four call declared the hand "locked". */
  isLocked: boolean;
  /** Which team must call/decline next in the doubling phase - null outside it. */
  doublingTurn: BalootTeam | null;
  currentTrick: BalootPlayedCard[];
  turnToPlay: SeatIndex | null;
  tricksWonBySeat: Record<SeatIndex, number>;
  /** Raw card points (tricks only) accumulated so far this deal, per team. */
  teamCardPoints: Record<BalootTeam, number>;
  /** Cumulative match score per team - first to 152 wins. */
  scores: Record<BalootTeam, number>;
  matchWinner: BalootTeam | null;
  /** The just-finished deal's score breakdown, for display between hands. Null before the first deal finishes. */
  lastDealResult: BalootDealScore | null;
  /** The receiving player's own seat and cards. */
  mySeat: SeatIndex;
  myHand: Card[];
  /** Cards `myHand` may legally play right now (empty unless it's my turn to play). */
  myLegalMoves: Card[];
  /** Calls legal right now (empty unless it's my turn to bid). */
  myLegalCalls: BalootBidCall[];
  /** Calls (including "decline") legal right now in the doubling phase for my team - empty unless it's my team's turn to call/decline. */
  myLegalDoublingCalls: (BalootDoublingCall | "decline")[];
}
