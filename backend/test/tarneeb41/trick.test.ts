import { describe, expect, it } from "vitest";
import type { Card } from "@dinari/shared";
import { isLegalPlay, trickWinner } from "../../src/games/tarneeb41/trick";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("isLegalPlay", () => {
  it("allows anything as the opening card of a trick", () => {
    expect(isLegalPlay([c("hearts", 5)], null, c("hearts", 5))).toBe(true);
  });

  it("requires following suit when the hand has it", () => {
    const hand = [c("hearts", 5), c("spades", 9)];
    expect(isLegalPlay(hand, "hearts", c("hearts", 5))).toBe(true);
    expect(isLegalPlay(hand, "hearts", c("spades", 9))).toBe(false);
  });

  it("allows any card (including trump) when void in the led suit", () => {
    const hand = [c("spades", 9), c("clubs", 2)];
    expect(isLegalPlay(hand, "hearts", c("spades", 9))).toBe(true);
    expect(isLegalPlay(hand, "hearts", c("clubs", 2))).toBe(true);
  });
});

describe("trickWinner", () => {
  it("awards the highest card of the suit led when no trump is played", () => {
    const plays = [
      { seat: 0 as const, card: c("hearts", 5) },
      { seat: 1 as const, card: c("hearts", 12) },
      { seat: 2 as const, card: c("spades", 14) }, // off-suit, can't win
      { seat: 3 as const, card: c("hearts", 9) },
    ];
    expect(trickWinner(plays, "clubs")).toBe(1);
  });

  it("awards the highest trump over any non-trump, regardless of rank", () => {
    const plays = [
      { seat: 0 as const, card: c("hearts", 14) }, // ace led, high, but not trump
      { seat: 1 as const, card: c("spades", 2) }, // lowest trump card
      { seat: 2 as const, card: c("hearts", 10) },
      { seat: 3 as const, card: c("hearts", 12) },
    ];
    expect(trickWinner(plays, "spades")).toBe(1);
  });

  it("picks the highest among multiple trumps played", () => {
    const plays = [
      { seat: 0 as const, card: c("clubs", 5) },
      { seat: 1 as const, card: c("spades", 9) },
      { seat: 2 as const, card: c("spades", 3) },
      { seat: 3 as const, card: c("spades", 13) },
    ];
    expect(trickWinner(plays, "spades")).toBe(3);
  });
});
