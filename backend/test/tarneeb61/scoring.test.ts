import { describe, expect, it } from "vitest";
import {
  KABOOT_BID_MADE_BONUS,
  KABOOT_BID_FAILED_PENALTY,
  KABOOT_MADE_BONUS,
  MATCH_TARGET,
  checkMatchWin,
  scoreDeal,
  type DealOutcome,
} from "../../src/games/tarneeb61/scoring";

function outcome(overrides: Partial<DealOutcome> = {}): DealOutcome {
  return { bidderTeam: 0, contract: 8, bidderTricks: 8, ...overrides };
}

describe("scoreDeal", () => {
  it("a made contract (< 13) scores the bidder their ACTUAL trick count, not the bid value - defense scores 0", () => {
    const result = scoreDeal(outcome({ contract: 8, bidderTricks: 10 }));
    expect(result).toEqual({ team0Points: 10, team1Points: 0 });
  });

  it("exactly meeting the contract still scores the actual (equal) trick count", () => {
    const result = scoreDeal(outcome({ contract: 8, bidderTricks: 8 }));
    expect(result).toEqual({ team0Points: 8, team1Points: 0 });
  });

  it("a failed contract (< 13) costs the bidder the CONTRACT value, not their actual trick count - defense scores their own tricks", () => {
    const result = scoreDeal(outcome({ contract: 9, bidderTricks: 6 }));
    expect(result).toEqual({ team0Points: -9, team1Points: 7 }); // defense took the other 7 tricks
  });

  it("credits the right team when the bidder is team 1", () => {
    const made = scoreDeal(outcome({ bidderTeam: 1, contract: 8, bidderTricks: 9 }));
    expect(made).toEqual({ team0Points: 0, team1Points: 9 });

    const failed = scoreDeal(outcome({ bidderTeam: 1, contract: 9, bidderTricks: 6 }));
    expect(failed).toEqual({ team0Points: 7, team1Points: -9 });
  });

  it("an unbid-for sweep (contract < 13 but bidder wins all 13) scores the flat Kaboot-made bonus, not the raw 13", () => {
    const result = scoreDeal(outcome({ contract: 8, bidderTricks: 13 }));
    expect(result).toEqual({ team0Points: KABOOT_MADE_BONUS, team1Points: 0 });
  });

  it("bidding Kaboot (13) and making it scores the big flat bonus", () => {
    const result = scoreDeal(outcome({ contract: 13, bidderTricks: 13 }));
    expect(result).toEqual({ team0Points: KABOOT_BID_MADE_BONUS, team1Points: 0 });
  });

  it("bidding Kaboot and failing by even one trick costs a flat penalty, and doubles the defense's actual trick count", () => {
    const result = scoreDeal(outcome({ contract: 13, bidderTricks: 12 }));
    expect(result).toEqual({ team0Points: -KABOOT_BID_FAILED_PENALTY, team1Points: 2 }); // 1 defense trick * 2
  });

  it("failing Kaboot badly still only costs the flat penalty (not scaled to how badly it failed)", () => {
    const result = scoreDeal(outcome({ contract: 13, bidderTricks: 0 }));
    expect(result).toEqual({ team0Points: -KABOOT_BID_FAILED_PENALTY, team1Points: 26 }); // 13 defense tricks * 2
  });
});

describe("checkMatchWin", () => {
  it("no winner below the target", () => {
    expect(checkMatchWin({ 0: 40, 1: 55 })).toEqual({ winner: null });
  });

  it("the first team to reach (or exceed) the target wins", () => {
    expect(checkMatchWin({ 0: MATCH_TARGET, 1: 10 })).toEqual({ winner: 0 });
    expect(checkMatchWin({ 0: 10, 1: MATCH_TARGET + 5 })).toEqual({ winner: 1 });
  });

  it("a negative score (a failed contract) is not a win for either side", () => {
    expect(checkMatchWin({ 0: -9, 1: 30 })).toEqual({ winner: null });
  });
});
