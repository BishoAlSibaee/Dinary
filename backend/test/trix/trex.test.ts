import { describe, expect, it } from "vitest";
import type { Card } from "@dinari/shared";
import { applyTrexPlay, isLegalTrexPlay, legalTrexMoves, type SuitBounds } from "../../src/games/trix/trex";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("isLegalTrexPlay", () => {
  it("only a Jack (11) can open an unstarted suit", () => {
    const bounds: SuitBounds = {};
    expect(isLegalTrexPlay(bounds, c("hearts", 11))).toBe(true);
    expect(isLegalTrexPlay(bounds, c("hearts", 10))).toBe(false);
    expect(isLegalTrexPlay(bounds, c("hearts", 12))).toBe(false);
  });

  it("extends an open suit one step down or up, nothing else", () => {
    const bounds: SuitBounds = { hearts: { low: 9, high: 12 } };
    expect(isLegalTrexPlay(bounds, c("hearts", 8))).toBe(true); // extends down
    expect(isLegalTrexPlay(bounds, c("hearts", 13))).toBe(true); // extends up
    expect(isLegalTrexPlay(bounds, c("hearts", 7))).toBe(false); // skips 8
    expect(isLegalTrexPlay(bounds, c("hearts", 14))).toBe(false); // skips 13
    expect(isLegalTrexPlay(bounds, c("hearts", 10))).toBe(false); // already played
  });

  it("a suit's own bounds don't affect other suits", () => {
    const bounds: SuitBounds = { hearts: { low: 11, high: 11 } };
    expect(isLegalTrexPlay(bounds, c("spades", 11))).toBe(true);
    expect(isLegalTrexPlay(bounds, c("spades", 10))).toBe(false);
  });
});

describe("legalTrexMoves", () => {
  it("filters a hand down to just the legal cards", () => {
    const bounds: SuitBounds = { hearts: { low: 11, high: 11 } };
    const hand = [c("hearts", 10), c("hearts", 12), c("spades", 5), c("clubs", 11)];
    expect(legalTrexMoves(hand, bounds).map((x) => `${x.suit}-${x.rank}`)).toEqual(["hearts-10", "hearts-12", "clubs-11"]);
  });
});

describe("applyTrexPlay", () => {
  it("opens a suit at [11, 11] when its Jack is played", () => {
    expect(applyTrexPlay({}, c("diamonds", 11))).toEqual({ diamonds: { low: 11, high: 11 } });
  });

  it("extends the low bound down, and the high bound up, independently", () => {
    const opened = applyTrexPlay({}, c("diamonds", 11));
    const extendedDown = applyTrexPlay(opened, c("diamonds", 10));
    expect(extendedDown.diamonds).toEqual({ low: 10, high: 11 });

    const extendedUp = applyTrexPlay(extendedDown, c("diamonds", 12));
    expect(extendedUp.diamonds).toEqual({ low: 10, high: 12 });
  });

  it("does not mutate the input bounds object", () => {
    const bounds: SuitBounds = { hearts: { low: 11, high: 11 } };
    applyTrexPlay(bounds, c("hearts", 12));
    expect(bounds.hearts).toEqual({ low: 11, high: 11 });
  });
});
