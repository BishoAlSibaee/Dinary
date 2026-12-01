import type { Suit } from "@dinari/shared";
import type { BalootRank } from "./deck";
import type { ContractType } from "./ranking";

export type Team = 0 | 1;

/** Card points, trump suit only, in a Hokum deal - low value ranks (7,8) are always worth 0. */
export const TRUMP_CARD_POINTS: Record<BalootRank, number> = { 7: 0, 8: 0, 9: 14, 10: 10, 11: 20, 12: 3, 13: 4, 14: 11 };
/** Card points for Sun, and for every non-trump suit in a Hokum deal. */
export const NON_TRUMP_CARD_POINTS: Record<BalootRank, number> = { 7: 0, 8: 0, 9: 0, 10: 10, 11: 2, 12: 3, 13: 4, 14: 11 };

/** Bonus to whoever wins the last (8th) trick of a deal. */
export const LAST_TRICK_BONUS = 10;

export function cardPoints(rank: BalootRank, suit: Suit, contract: ContractType, trumpSuit: Suit | null): number {
  if (contract === "hokum" && suit === trumpSuit) return TRUMP_CARD_POINTS[rank];
  return NON_TRUMP_CARD_POINTS[rank];
}

/** Total raw points in play for one deal, including the last-trick bonus (see RULES.md "نقاط الأوراق"). */
export function dealTotalPoints(contract: ContractType): number {
  return contract === "hokum" ? 162 : 130;
}

/** Flat Kaboot bonus (sweeping all 8 tricks) - does not scale with anything; see RULES.md for why this was chosen over Pagat's doubling-escalated version. */
export const KABOOT_POINTS: Record<ContractType, number> = { hokum: 25, sun: 44 };
/** The narrow "reverse Kaboot" special case (see RULES.md) replaces the ordinary Sun Kaboot bonus with this instead. */
export const REVERSE_KABOOT_POINTS = 88;

/** First team to reach this cumulative match score wins (see RULES.md "هيكل المباراة"). */
export const MATCH_TARGET = 152;

export interface DealPoints {
  buyerTeam: Team;
  /** Raw card points (including any awarded declared-project points - see projects.ts) captured by the buyer's team this deal. */
  buyerCardPoints: number;
  /** Same, for the defending team. Must sum with `buyerCardPoints` to `dealTotalPoints(contract)`. */
  defenseCardPoints: number;
  contract: ContractType;
  /** True if one team took all 8 tricks this deal (the other took none). */
  isKaboot: boolean;
  kabootTeam: Team | null;
  /**
   * True only for the narrow "reverse Kaboot" case: Sun contract, buyer is
   * the seat to the dealer's right, buyer held at least one Ace in their
   * original hand, and the buyer's team took zero tricks. Overrides the
   * ordinary Kaboot bonus for the defense (88 instead of 44) rather than
   * stacking with it.
   */
  isReverseKaboot: boolean;
}

export interface DealScore {
  team0Points: number;
  team1Points: number;
  /**
   * Which team "won" this deal's card-point contest (the buyer if it
   * succeeded, otherwise the defense) - independent of the doubling
   * multiplier. Used by Gahwa (see DoublingState below) to end the match
   * immediately regardless of cumulative score.
   */
  winningTeam: Team;
}

function forTeam(buyerTeam: Team, buyerPoints: number, defensePoints: number, winningTeam: Team): DealScore {
  return buyerTeam === 0
    ? { team0Points: buyerPoints, team1Points: defensePoints, winningTeam }
    : { team0Points: defensePoints, team1Points: buyerPoints, winningTeam };
}

/** A deal's doubling multiplier (see RULES.md "الدبل") - 1 means undoubled. */
export type DoublingMultiplier = 1 | 2 | 3 | 4;

/**
 * Converts one deal's raw outcome into match-score points for each team:
 * the buyer's team keeps what it actually won only if it exceeded half the
 * deal's total (see RULES.md "نتيجة الصفقة"); otherwise the defense takes
 * the entire deal and the buyer scores zero. `multiplier` (see RULES.md
 * "الدبل") scales that card-point result in full (×1/2/3/4) - but NOT the
 * flat Kaboot/reverse-Kaboot bonus, which stays fixed at every doubling
 * level by explicit product decision (Pagat.com is the only source found
 * that says Kaboot should also scale, and was not corroborated).
 */
export function scoreDeal(deal: DealPoints, multiplier: DoublingMultiplier = 1): DealScore {
  const total = dealTotalPoints(deal.contract);
  const buyerSucceeds = deal.buyerCardPoints > total / 2;
  const defenseTeam: Team = deal.buyerTeam === 0 ? 1 : 0;

  if (deal.isReverseKaboot) {
    // Reverse Kaboot is its own flat bonus, like ordinary Kaboot - never scaled by doubling (see RULES.md).
    return forTeam(deal.buyerTeam, 0, REVERSE_KABOOT_POINTS, defenseTeam);
  }

  let buyerPoints = (buyerSucceeds ? deal.buyerCardPoints : 0) * multiplier;
  let defensePoints = (buyerSucceeds ? deal.defenseCardPoints : total) * multiplier;

  if (deal.isKaboot && deal.kabootTeam !== null) {
    const bonus = KABOOT_POINTS[deal.contract]; // flat - never scaled, even when doubled
    if (deal.kabootTeam === deal.buyerTeam) buyerPoints += bonus;
    else defensePoints += bonus;
  }

  return forTeam(deal.buyerTeam, buyerPoints, defensePoints, buyerSucceeds ? deal.buyerTeam : defenseTeam);
}

export interface MatchCheckResult {
  winner: Team | null;
  /** True when both teams crossed the target in the same deal with an exact tie - play one more deal to break it (see RULES.md). */
  needsTiebreakDeal: boolean;
}

/** First team at or above MATCH_TARGET wins; the higher score wins a simultaneous crossing, an exact tie needs one more deal. */
export function checkMatchWin(scores: Record<Team, number>): MatchCheckResult {
  const reached0 = scores[0] >= MATCH_TARGET;
  const reached1 = scores[1] >= MATCH_TARGET;

  if (reached0 && reached1) {
    if (scores[0] === scores[1]) return { winner: null, needsTiebreakDeal: true };
    return { winner: scores[0] > scores[1] ? 0 : 1, needsTiebreakDeal: false };
  }
  if (reached0) return { winner: 0, needsTiebreakDeal: false };
  if (reached1) return { winner: 1, needsTiebreakDeal: false };
  return { winner: null, needsTiebreakDeal: false };
}
