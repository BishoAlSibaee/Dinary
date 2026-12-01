import { describe, expect, it } from "vitest";
import type { Card } from "@dinari/shared";
import { biddingOrder, canCallAshkal, isWeakHand } from "../../src/games/baloot/bidding";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("biddingOrder", () => {
  it("starts at the dealer's right and ends with the dealer", () => {
    expect(biddingOrder(0)).toEqual([1, 2, 3, 0]);
    expect(biddingOrder(2)).toEqual([3, 0, 1, 2]);
  });
});

describe("canCallAshkal", () => {
  it("only the last two seats in round 1 (positions 2 and 3) may call it", () => {
    expect(canCallAshkal(0, 1)).toBe(false);
    expect(canCallAshkal(1, 1)).toBe(false);
    expect(canCallAshkal(2, 1)).toBe(true);
    expect(canCallAshkal(3, 1)).toBe(true);
  });

  it("never allowed in round 2, even at positions 2/3", () => {
    expect(canCallAshkal(2, 2)).toBe(false);
    expect(canCallAshkal(3, 2)).toBe(false);
  });
});

describe("isWeakHand", () => {
  it("true only when all 5 initial cards are rank 7-9", () => {
    const weak = [c("hearts", 7), c("spades", 8), c("clubs", 9), c("diamonds", 7), c("hearts", 8)];
    expect(isWeakHand(weak)).toBe(true);
  });

  it("false if even one card is rank 10 or higher", () => {
    const notWeak = [c("hearts", 7), c("spades", 8), c("clubs", 9), c("diamonds", 7), c("hearts", 10)];
    expect(isWeakHand(notWeak)).toBe(false);
  });

  it("false for anything other than exactly 5 cards", () => {
    expect(isWeakHand([c("hearts", 7), c("spades", 8)])).toBe(false);
  });
});
