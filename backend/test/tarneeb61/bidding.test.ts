import { describe, expect, it } from "vitest";
import { biddingOrder, isValidBidValue, KABOOT_BID, MAX_BID, MIN_BID } from "../../src/games/tarneeb61/bidding";

describe("isValidBidValue", () => {
  it("accepts integers from 7 to 13", () => {
    for (let v = MIN_BID; v <= MAX_BID; v++) expect(isValidBidValue(v)).toBe(true);
  });

  it("rejects below 7, above 13, and non-integers", () => {
    expect(isValidBidValue(6)).toBe(false);
    expect(isValidBidValue(14)).toBe(false);
    expect(isValidBidValue(7.5)).toBe(false);
  });

  it("13 is the Kaboot bid", () => {
    expect(KABOOT_BID).toBe(13);
  });
});

describe("biddingOrder", () => {
  it("starts at the dealer's right and ends with the dealer", () => {
    expect(biddingOrder(0)).toEqual([1, 2, 3, 0]);
    expect(biddingOrder(2)).toEqual([3, 0, 1, 2]);
  });
});
