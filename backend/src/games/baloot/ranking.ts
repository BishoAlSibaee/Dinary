import type { Suit } from "@dinari/shared";
import type { BalootRank } from "./deck";

/**
 * Baloot has TWO unrelated rank tables (see RULES.md "ترتيب الأوراق") -
 * mixing them up is the single easiest mistake to make in this engine:
 *  - Trick-taking rank (who wins a trick) - this file's TRUMP_TRICK_RANK /
 *    NON_TRUMP_TRICK_RANK, via `trickRank()`.
 *  - Sequence rank (whose declared Sira/50/100 run is higher) - SEQUENCE_RANK,
 *    the "plain" A-K-Q-J-10-9-8-7 order. Never use this to resolve a trick.
 */
export type ContractType = "hokum" | "sun";

/** Trick-taking strength for non-trump suits, and for every suit when the contract is Sun - low to high: 7,8,9,J,Q,K,10,A. */
export const NON_TRUMP_TRICK_RANK: Record<BalootRank, number> = { 7: 0, 8: 1, 9: 2, 11: 3, 12: 4, 13: 5, 10: 6, 14: 7 };

/** Trick-taking strength for the trump suit only, in a Hokum deal - low to high: 7,8,Q,K,10,A,9,J (the trump J and 9 outrank the Ace). */
export const TRUMP_TRICK_RANK: Record<BalootRank, number> = { 7: 0, 8: 1, 12: 2, 13: 3, 10: 4, 14: 5, 9: 6, 11: 7 };

/** Sequence strength for comparing declared projects - the "plain" order, low to high: 7,8,9,10,J,Q,K,A. */
export const SEQUENCE_RANK: Record<BalootRank, number> = { 7: 0, 8: 1, 9: 2, 10: 3, 11: 4, 12: 5, 13: 6, 14: 7 };

/**
 * Trick-taking strength of a `rank` of `suit`, given the deal's contract and
 * trump suit (`trumpSuit` is null for Sun, where no suit is ever trump).
 */
export function trickRank(rank: BalootRank, suit: Suit, contract: ContractType, trumpSuit: Suit | null): number {
  if (contract === "hokum" && suit === trumpSuit) return TRUMP_TRICK_RANK[rank];
  return NON_TRUMP_TRICK_RANK[rank];
}
