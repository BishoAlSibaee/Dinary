import { describe, expect, it } from "vitest";
import type { Card } from "@dinari/shared";
import { isLegalPlay, trickWinner, type PlayedCard } from "../../src/games/tarneeb61/trick";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("isLegalPlay", () => {
  it("must follow the led suit when holding one", () => {
    const hand = [c("hearts", 5), c("spades", 14)];
    expect(isLegalPlay(hand, "hearts", c("hearts", 5))).toBe(true);
    expect(isLegalPlay(hand, "hearts", c("spades", 14))).toBe(false);
  });

  it("any card is legal when void of the led suit", () => {
    const hand = [c("spades", 14), c("clubs", 2)];
    expect(isLegalPlay(hand, "hearts", c("spades", 14))).toBe(true);
    expect(isLegalPlay(hand, "hearts", c("clubs", 2))).toBe(true);
  });

  it("the first card of a trick (no led suit yet) is always legal", () => {
    expect(isLegalPlay([c("hearts", 5)], null, c("hearts", 5))).toBe(true);
  });
});

describe("trickWinner", () => {
  it("highest card of the led suit wins when no trump was played", () => {
    const trick: PlayedCard[] = [
      { seat: 0, card: c("hearts", 10) },
      { seat: 1, card: c("hearts", 14) },
      { seat: 2, card: c("clubs", 5) }, // off-suit, never competes
      { seat: 3, card: c("hearts", 2) },
    ];
    expect(trickWinner(trick, "spades")).toBe(1);
  });

  it("any trump beats every card of the led suit, however high", () => {
    const trick: PlayedCard[] = [
      { seat: 0, card: c("hearts", 14) },
      { seat: 1, card: c("spades", 2) },
      { seat: 2, card: c("hearts", 10) },
      { seat: 3, card: c("hearts", 13) },
    ];
    expect(trickWinner(trick, "spades")).toBe(1);
  });

  it("the highest trump wins when multiple trumps are played", () => {
    const trick: PlayedCard[] = [
      { seat: 0, card: c("hearts", 14) },
      { seat: 1, card: c("spades", 5) },
      { seat: 2, card: c("spades", 12) },
      { seat: 3, card: c("spades", 9) },
    ];
    expect(trickWinner(trick, "spades")).toBe(2);
  });
});
