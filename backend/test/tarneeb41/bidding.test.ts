import { describe, expect, it } from "vitest";
import {
  DOUBLE_BID_THRESHOLD,
  bidPointValue,
  biddingOrder,
  isValidBidValue,
} from "../../src/games/tarneeb41/bidding";

describe("isValidBidValue", () => {
  it("accepts integers 2..10", () => {
    for (let v = 2; v <= 10; v++) expect(isValidBidValue(v)).toBe(true);
  });

  it("rejects out-of-range and non-integer values", () => {
    for (const v of [1, 0, -1, 11, 100, 1.5, NaN]) {
      expect(isValidBidValue(v)).toBe(false);
    }
  });
});

describe("biddingOrder", () => {
  it("starts at the dealer's right and ends with the dealer", () => {
    expect(biddingOrder(0)).toEqual([1, 2, 3, 0]);
    expect(biddingOrder(1)).toEqual([2, 3, 0, 1]);
    expect(biddingOrder(2)).toEqual([3, 0, 1, 2]);
    expect(biddingOrder(3)).toEqual([0, 1, 2, 3]);
  });

  it("always covers all 4 seats exactly once", () => {
    for (const dealer of [0, 1, 2, 3] as const) {
      expect(new Set(biddingOrder(dealer))).toEqual(new Set([0, 1, 2, 3]));
    }
  });
});

describe("bidPointValue", () => {
  it("equals the bid below the doubling threshold", () => {
    for (let v = 2; v < DOUBLE_BID_THRESHOLD; v++) expect(bidPointValue(v)).toBe(v);
  });

  it("doubles the bid at and above the threshold", () => {
    expect(bidPointValue(7)).toBe(14);
    expect(bidPointValue(8)).toBe(16);
    expect(bidPointValue(9)).toBe(18);
    expect(bidPointValue(10)).toBe(20);
  });
});
