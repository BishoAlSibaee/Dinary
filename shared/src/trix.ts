import type { Card, Suit } from "./cards";
import type { SeatIndex } from "./table";

/**
 * Client-facing shape of a Trix game in progress. Sent personalised to each
 * player over the `trix_state` message (see messages.ts) - `myHand` is the
 * only field that differs between recipients. Mirrors the server-only
 * `TrixSnapshot` in backend/src/games/trix/engine.ts.
 */
export const TRIX_GAME_TYPES = ["lawtoosh", "diamonds", "queens", "kingOfHearts", "trex"] as const;
export type TrixGameType = (typeof TRIX_GAME_TYPES)[number];

export type TrixPhase = "choosing" | "playing" | "hand_over" | "match_over";

export interface TrixPlayedCard {
  seat: SeatIndex;
  card: Card;
}

/** Lowest/highest rank currently open for a suit in the Trex sub-game; absent = not started. */
export type TrixSuitBounds = Partial<Record<Suit, { low: number; high: number }>>;

export interface TrixView {
  phase: TrixPhase;
  /** Seat that picks the sub-game for the current hand (and leads it). */
  currentChooser: SeatIndex;
  /** Of the 5 sub-games, which ones the current chooser hasn't picked yet this block. */
  remainingGames: TrixGameType[];
  currentGame: TrixGameType | null;
  /** Seat expected to play (or pass, in Trex) next, or null between tricks/outside play. */
  turnToPlay: SeatIndex | null;
  /** Trick-based games only (empty for Trex). */
  currentTrick: TrixPlayedCard[];
  /** Trex only. */
  trexBounds: TrixSuitBounds;
  /** Trex only: seats in the order they emptied their hand. */
  trexFinishOrder: SeatIndex[];
  /** How many of the 4 players (chooser blocks) have finished their 5 games. */
  blocksCompleted: number;
  /** True: partners (seats 0+2, 1+3) share a score. False: all 4 seats score independently. */
  partnership: boolean;
  /** Always per-seat; sum by team (partnership) or compare directly (solo) for display. */
  scores: Record<SeatIndex, number>;
  /** The winning seat(s): both partners if `partnership`, one seat solo. Null = tie. */
  winner: SeatIndex[] | null;
  /** The receiving player's own seat and cards. */
  mySeat: SeatIndex;
  myHand: Card[];
  /** Cards `myHand` may legally play right now (empty unless it's my turn). */
  myLegalMoves: Card[];
}
