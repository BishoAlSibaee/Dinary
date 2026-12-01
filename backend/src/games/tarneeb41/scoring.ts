import type { SeatIndex } from "@dinari/shared";
import { bidPointValue } from "./bidding";

/**
 * Points a single player earns (or loses) for one hand: the bid's point
 * value if they took at least as many tricks as they bid, otherwise the
 * negative of it. "At least" - overtricks don't earn extra (see RULES.md).
 */
export function handScoreDelta(bid: number, tricksWon: number): number {
  const value = bidPointValue(bid);
  return tricksWon >= bid ? value : -value;
}

export interface WinCheckResult {
  /** The team that just won the match, if any. */
  winner: 0 | 1 | null;
  /** Threshold to use for the next check (bumped by 10 on a simultaneous tie). */
  nextThreshold: number;
}

/**
 * A team (seats 0+2, or 1+3) wins once one of its players' cumulative score
 * reaches `threshold` AND the partner's score is strictly positive. If both
 * teams qualify in the same check, it's a tie: the threshold rises by 10 and
 * the match continues. See RULES.md "نهاية اللعبة".
 */
export function checkWin(scores: Record<SeatIndex, number>, threshold: number): WinCheckResult {
  const qualifies = (a: SeatIndex, b: SeatIndex): boolean =>
    (scores[a] >= threshold && scores[b] > 0) || (scores[b] >= threshold && scores[a] > 0);

  const team0 = qualifies(0, 2);
  const team1 = qualifies(1, 3);

  if (team0 && team1) return { winner: null, nextThreshold: threshold + 10 };
  if (team0) return { winner: 0, nextThreshold: threshold };
  if (team1) return { winner: 1, nextThreshold: threshold };
  return { winner: null, nextThreshold: threshold };
}
