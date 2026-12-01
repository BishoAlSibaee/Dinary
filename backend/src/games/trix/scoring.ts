import type { PlayedCard } from "./trick";
import type { AvoidanceGame } from "./types";

/** Points lost per trick taken in لطوش (see RULES.md). */
export const LAWTOOSH_TRICK_PENALTY = 15;
/** Points lost per diamond card captured in دينار. */
export const DIAMOND_CARD_PENALTY = 10;
/** Points lost per Queen captured in بنات. */
export const QUEEN_CARD_PENALTY = 25;
/** Points lost for capturing the King of Hearts in ختيار الكبا. */
export const KING_OF_HEARTS_PENALTY = 75;
/** Trex finish-order bonuses: 1st, 2nd, 3rd, 4th to empty their hand. */
export const TREX_FINISH_BONUS = [200, 150, 100, 50] as const;

/** Rank of a Queen / the King of Hearts - also used to detect the "hand ends early" cards. */
export const QUEEN_RANK = 12;
export const KING_RANK = 13;
/** بنات ends the instant all 4 queens have been captured (see RULES.md). */
export const QUEENS_TO_END_HAND = 4;

/**
 * Points lost (a positive magnitude - the caller subtracts it from the
 * capturing team) for winning `trick` in one of the 4 avoidance games.
 */
export function trickPenalty(game: AvoidanceGame, trick: readonly PlayedCard[]): number {
  switch (game) {
    case "lawtoosh":
      return LAWTOOSH_TRICK_PENALTY;
    case "diamonds":
      return trick.filter((p) => p.card.suit === "diamonds").length * DIAMOND_CARD_PENALTY;
    case "queens":
      return trick.filter((p) => p.card.rank === QUEEN_RANK).length * QUEEN_CARD_PENALTY;
    case "kingOfHearts":
      return trick.some((p) => p.card.suit === "hearts" && p.card.rank === KING_RANK) ? KING_OF_HEARTS_PENALTY : 0;
  }
}
