import { describe, expect, it } from "vitest";
import {
  KABOOT_POINTS,
  MATCH_TARGET,
  REVERSE_KABOOT_POINTS,
  cardPoints,
  checkMatchWin,
  dealTotalPoints,
  scoreDeal,
  type DealPoints,
} from "../../src/games/baloot/scoring";

describe("cardPoints", () => {
  it("Sun / non-trump suit values sum to 30 per suit", () => {
    const ranks: [number, number][] = [[7, 0], [8, 0], [9, 0], [10, 10], [11, 2], [12, 3], [13, 4], [14, 11]];
    let sum = 0;
    for (const [rank, expected] of ranks) {
      const v = cardPoints(rank as never, "hearts", "sun", null);
      expect(v).toBe(expected);
      sum += v;
    }
    expect(sum).toBe(30);
  });

  it("trump suit values in Hokum sum to 62, with the Jack and 9 worth the most", () => {
    const ranks: [number, number][] = [[7, 0], [8, 0], [9, 14], [10, 10], [11, 20], [12, 3], [13, 4], [14, 11]];
    let sum = 0;
    for (const [rank, expected] of ranks) {
      const v = cardPoints(rank as never, "spades", "hokum", "spades");
      expect(v).toBe(expected);
      sum += v;
    }
    expect(sum).toBe(62);
  });

  it("a Hokum deal's non-trump suits use the same values as Sun", () => {
    expect(cardPoints(14, "hearts", "hokum", "spades")).toBe(cardPoints(14, "hearts", "sun", null));
  });
});

describe("dealTotalPoints", () => {
  it("Sun = 130 (30*4 + 10 last-trick bonus), Hokum = 162 (62 + 30*3 + 10)", () => {
    expect(dealTotalPoints("sun")).toBe(130);
    expect(dealTotalPoints("hokum")).toBe(162);
  });
});

function baseDeal(overrides: Partial<DealPoints> = {}): DealPoints {
  return {
    buyerTeam: 0,
    buyerCardPoints: 90,
    defenseCardPoints: 72,
    contract: "hokum",
    isKaboot: false,
    kabootTeam: null,
    isReverseKaboot: false,
    ...overrides,
  };
}

describe("scoreDeal", () => {
  it("buyer keeps what they won when they exceed half (Hokum: 82+ of 162)", () => {
    const result = scoreDeal(baseDeal({ buyerCardPoints: 90, defenseCardPoints: 72 }));
    expect(result).toEqual({ team0Points: 90, team1Points: 72, winningTeam: 0 });
  });

  it("an exact half (81/162) fails the buyer - all 162 goes to the defense", () => {
    const result = scoreDeal(baseDeal({ buyerCardPoints: 81, defenseCardPoints: 81 }));
    expect(result).toEqual({ team0Points: 0, team1Points: 162, winningTeam: 1 });
  });

  it("Sun: buyer needs 66+ of 130; exactly 65 fails", () => {
    const fails = scoreDeal(baseDeal({ contract: "sun", buyerCardPoints: 65, defenseCardPoints: 65 }));
    expect(fails).toEqual({ team0Points: 0, team1Points: 130, winningTeam: 1 });

    const succeeds = scoreDeal(baseDeal({ contract: "sun", buyerCardPoints: 66, defenseCardPoints: 64 }));
    expect(succeeds).toEqual({ team0Points: 66, team1Points: 64, winningTeam: 0 });
  });

  it("credits the right team when the buyer is team 1", () => {
    const result = scoreDeal(baseDeal({ buyerTeam: 1, buyerCardPoints: 90, defenseCardPoints: 72 }));
    expect(result).toEqual({ team0Points: 72, team1Points: 90, winningTeam: 1 });
  });

  it("adds the flat Kaboot bonus for whichever team swept all 8 tricks", () => {
    const buyerSwept = scoreDeal(baseDeal({ buyerCardPoints: 162, defenseCardPoints: 0, isKaboot: true, kabootTeam: 0 }));
    expect(buyerSwept).toEqual({ team0Points: 162 + KABOOT_POINTS.hokum, team1Points: 0, winningTeam: 0 });

    // Defense sweeps -> buyer necessarily fails (0 raw points), defense gets the fail-rule total AND the Kaboot bonus.
    const defenseSwept = scoreDeal(baseDeal({ buyerCardPoints: 0, defenseCardPoints: 162, isKaboot: true, kabootTeam: 1 }));
    expect(defenseSwept).toEqual({ team0Points: 0, team1Points: 162 + KABOOT_POINTS.hokum, winningTeam: 1 });
  });

  it("reverse Kaboot replaces (not stacks with) the ordinary bonus: buyer 0, defense flat 88", () => {
    const result = scoreDeal(
      baseDeal({ contract: "sun", buyerCardPoints: 0, defenseCardPoints: 130, isKaboot: true, kabootTeam: 1, isReverseKaboot: true }),
    );
    expect(result).toEqual({ team0Points: 0, team1Points: REVERSE_KABOOT_POINTS, winningTeam: 1 });
  });

  describe("doubling multiplier", () => {
    it("defaults to ×1 (undoubled) when omitted", () => {
      const withDefault = scoreDeal(baseDeal({ buyerCardPoints: 90, defenseCardPoints: 72 }));
      const withExplicit1 = scoreDeal(baseDeal({ buyerCardPoints: 90, defenseCardPoints: 72 }), 1);
      expect(withDefault).toEqual(withExplicit1);
    });

    it("scales the card-point success result in full (×2/×3/×4)", () => {
      const base = baseDeal({ buyerCardPoints: 90, defenseCardPoints: 72 });
      expect(scoreDeal(base, 2)).toEqual({ team0Points: 180, team1Points: 144, winningTeam: 0 });
      expect(scoreDeal(base, 3)).toEqual({ team0Points: 270, team1Points: 216, winningTeam: 0 });
      expect(scoreDeal(base, 4)).toEqual({ team0Points: 360, team1Points: 288, winningTeam: 0 });
    });

    it("scales the fail-rule flat payout too (the entire deal total to the defense)", () => {
      const failed = baseDeal({ buyerCardPoints: 81, defenseCardPoints: 81 });
      expect(scoreDeal(failed, 2)).toEqual({ team0Points: 0, team1Points: 324, winningTeam: 1 });
    });

    it("never scales the flat Kaboot bonus, even when doubled", () => {
      const swept = baseDeal({ buyerCardPoints: 162, defenseCardPoints: 0, isKaboot: true, kabootTeam: 0 });
      // Card points double to 324, but the Kaboot bonus (25) is added unscaled on top - not 50.
      expect(scoreDeal(swept, 2)).toEqual({ team0Points: 324 + KABOOT_POINTS.hokum, team1Points: 0, winningTeam: 0 });
    });

    it("never scales reverse Kaboot's flat bonus either", () => {
      const result = scoreDeal(
        baseDeal({ contract: "sun", buyerCardPoints: 0, defenseCardPoints: 130, isKaboot: true, kabootTeam: 1, isReverseKaboot: true }),
        4,
      );
      expect(result).toEqual({ team0Points: 0, team1Points: REVERSE_KABOOT_POINTS, winningTeam: 1 });
    });
  });
});

describe("checkMatchWin", () => {
  it("no winner below the target", () => {
    expect(checkMatchWin({ 0: 100, 1: 140 })).toEqual({ winner: null, needsTiebreakDeal: false });
  });

  it("the first team to reach the target wins outright", () => {
    expect(checkMatchWin({ 0: MATCH_TARGET, 1: 100 })).toEqual({ winner: 0, needsTiebreakDeal: false });
    expect(checkMatchWin({ 0: 100, 1: MATCH_TARGET })).toEqual({ winner: 1, needsTiebreakDeal: false });
  });

  it("both cross in the same deal: the higher score wins", () => {
    expect(checkMatchWin({ 0: MATCH_TARGET + 10, 1: MATCH_TARGET })).toEqual({ winner: 0, needsTiebreakDeal: false });
  });

  it("both cross with an exact tie: needs a tiebreaker deal, no winner yet", () => {
    expect(checkMatchWin({ 0: MATCH_TARGET, 1: MATCH_TARGET })).toEqual({ winner: null, needsTiebreakDeal: true });
  });
});
