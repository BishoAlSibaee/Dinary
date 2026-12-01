import { describe, expect, it } from "vitest";
import type { Card } from "@dinari/shared";
import { isLegalPlay, trickWinner } from "../../src/games/trix/trick";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("isLegalPlay (no trump)", () => {
  it("allows anything as the opening card of a trick", () => {
    expect(isLegalPlay([c("hearts", 5)], null, c("hearts", 5))).toBe(true);
  });

  it("requires following suit when the hand has it", () => {
    const hand = [c("hearts", 5), c("spades", 9)];
    expect(isLegalPlay(hand, "hearts", c("hearts", 5))).toBe(true);
    expect(isLegalPlay(hand, "hearts", c("spades", 9))).toBe(false);
  });

  it("allows any card when void in the led suit (no trump to prefer)", () => {
    const hand = [c("spades", 9), c("clubs", 2)];
    expect(isLegalPlay(hand, "hearts", c("spades", 9))).toBe(true);
    expect(isLegalPlay(hand, "hearts", c("clubs", 2))).toBe(true);
  });
});

describe("trickWinner (no trump)", () => {
  it("awards the highest card of the suit led, ignoring off-suit discards", () => {
    const plays = [
      { seat: 0 as const, card: c("hearts", 5) },
      { seat: 1 as const, card: c("hearts", 12) },
      { seat: 2 as const, card: c("spades", 14) }, // off-suit ace can't win
      { seat: 3 as const, card: c("hearts", 9) },
    ];
    expect(trickWinner(plays)).toBe(1);
  });
});
