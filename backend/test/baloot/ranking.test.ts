import { describe, expect, it } from "vitest";
import type { Rank } from "@dinari/shared";
import { NON_TRUMP_TRICK_RANK, SEQUENCE_RANK, TRUMP_TRICK_RANK, trickRank } from "../../src/games/baloot/ranking";

/** Asserts strength strictly increases in the given low-to-high rank order. */
function expectAscending(table: Record<Rank, number>, order: Rank[]) {
  for (let i = 1; i < order.length; i++) {
    expect(table[order[i]]).toBeGreaterThan(table[order[i - 1]]);
  }
}

describe("NON_TRUMP_TRICK_RANK", () => {
  it("orders 7,8,9,J,Q,K,10,A low to high", () => {
    expectAscending(NON_TRUMP_TRICK_RANK, [7, 8, 9, 11, 12, 13, 10, 14]);
  });
});

describe("TRUMP_TRICK_RANK", () => {
  it("orders 7,8,Q,K,10,A,9,J low to high - the trump J and 9 outrank the Ace", () => {
    expectAscending(TRUMP_TRICK_RANK, [7, 8, 12, 13, 10, 14, 9, 11]);
    expect(TRUMP_TRICK_RANK[11]).toBeGreaterThan(TRUMP_TRICK_RANK[14]); // J > A
    expect(TRUMP_TRICK_RANK[9]).toBeGreaterThan(TRUMP_TRICK_RANK[14]); // 9 > A
  });
});

describe("SEQUENCE_RANK", () => {
  it("orders 7,8,9,10,J,Q,K,A low to high - the 'plain' order, distinct from both trick tables", () => {
    expectAscending(SEQUENCE_RANK, [7, 8, 9, 10, 11, 12, 13, 14]);
  });
});

describe("trickRank", () => {
  it("uses NON_TRUMP_TRICK_RANK for every suit in Sun (no trump exists)", () => {
    expect(trickRank(14, "hearts", "sun", null)).toBe(NON_TRUMP_TRICK_RANK[14]);
    expect(trickRank(11, "hearts", "sun", null)).toBe(NON_TRUMP_TRICK_RANK[11]);
  });

  it("uses TRUMP_TRICK_RANK only for the trump suit in Hokum", () => {
    expect(trickRank(11, "spades", "hokum", "spades")).toBe(TRUMP_TRICK_RANK[11]);
    expect(trickRank(11, "hearts", "hokum", "spades")).toBe(NON_TRUMP_TRICK_RANK[11]); // non-trump suit, same deal
  });
});
