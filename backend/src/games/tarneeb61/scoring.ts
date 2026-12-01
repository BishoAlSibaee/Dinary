import { KABOOT_BID } from "./bidding";

export type Team = 0 | 1;

/** Bidding team swept all 13 tricks despite bidding less than Kaboot (13) - see RULES.md. */
export const KABOOT_MADE_BONUS = 16;
/** Bidding team bid Kaboot (13) and made it. */
export const KABOOT_BID_MADE_BONUS = 26;
/** Bidding team bid Kaboot (13) and failed - a flat penalty, not scaled to the contract. */
export const KABOOT_BID_FAILED_PENALTY = 16;
/** First team to reach this cumulative match score wins (see RULES.md "هيكل المباراة"). */
export const MATCH_TARGET = 61;

export const TOTAL_TRICKS = 13;

export interface DealOutcome {
  bidderTeam: Team;
  /** The winning bid (7-13). */
  contract: number;
  /** Tricks actually won by the bidding team's seats combined. */
  bidderTricks: number;
}

export interface DealScore {
  team0Points: number;
  team1Points: number;
}

function forTeam(bidderTeam: Team, bidderPoints: number, defenderPoints: number): DealScore {
  return bidderTeam === 0 ? { team0Points: bidderPoints, team1Points: defenderPoints } : { team0Points: defenderPoints, team1Points: bidderPoints };
}

/**
 * Converts one deal's outcome into match-score points for each team. On a
 * failed contract BOTH deltas are nonzero (the bidder loses points, the
 * defense gains its own trick count) - but only ONE team's score can ever
 * *increase* per deal (see RULES.md "ملاحظة بنيوية مهمة"), which is what
 * `checkMatchWin` relies on to rule out a simultaneous threshold crossing.
 */
export function scoreDeal(outcome: DealOutcome): DealScore {
  const { bidderTeam, contract, bidderTricks } = outcome;
  const defenderTricks = TOTAL_TRICKS - bidderTricks;

  if (contract === KABOOT_BID) {
    if (bidderTricks === TOTAL_TRICKS) return forTeam(bidderTeam, KABOOT_BID_MADE_BONUS, 0);
    return forTeam(bidderTeam, -KABOOT_BID_FAILED_PENALTY, defenderTricks * 2);
  }

  if (bidderTricks >= contract) {
    // An unbid-for sweep (contract < 13 but the bidder won all 13 anyway) still gets the Kaboot bonus, not just their raw trick count.
    if (bidderTricks === TOTAL_TRICKS) return forTeam(bidderTeam, KABOOT_MADE_BONUS, 0);
    return forTeam(bidderTeam, bidderTricks, 0);
  }

  return forTeam(bidderTeam, -contract, defenderTricks);
}

export interface MatchCheckResult {
  winner: Team | null;
}

/**
 * First team to reach MATCH_TARGET wins. No simultaneous-crossing or tie
 * case is possible here (unlike Baloot): only one team's score can increase
 * in a given deal (see `scoreDeal`), so this is a plain check, as long as the
 * caller runs it after every single deal.
 */
export function checkMatchWin(scores: Record<Team, number>): MatchCheckResult {
  if (scores[0] >= MATCH_TARGET) return { winner: 0 };
  if (scores[1] >= MATCH_TARGET) return { winner: 1 };
  return { winner: null };
}
