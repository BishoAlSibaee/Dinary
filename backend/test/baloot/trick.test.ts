import { describe, expect, it } from "vitest";
import type { Card } from "@dinari/shared";
import { isLegalPlay, legalPlays, trickWinner, type PlayedCard } from "../../src/games/baloot/trick";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("trickWinner", () => {
  it("Sun: highest card of the led suit wins, other suits never compete", () => {
    const trick: PlayedCard[] = [
      { seat: 0, card: c("hearts", 10) },
      { seat: 1, card: c("spades", 14) }, // off-suit ace - irrelevant in Sun
      { seat: 2, card: c("hearts", 14) }, // highest heart
      { seat: 3, card: c("hearts", 9) },
    ];
    expect(trickWinner(trick, "sun", null)).toBe(2);
  });

  it("Hokum: any trump beats every card of the led suit, however high", () => {
    const trick: PlayedCard[] = [
      { seat: 0, card: c("hearts", 14) }, // led suit ace - normally strong
      { seat: 1, card: c("spades", 7) }, // lowest trump - still wins
      { seat: 2, card: c("hearts", 10) },
      { seat: 3, card: c("hearts", 13) },
    ];
    expect(trickWinner(trick, "hokum", "spades")).toBe(1);
  });

  it("Hokum: among trumps, the trump-suit rank table applies (J beats A beats 10)", () => {
    const trick: PlayedCard[] = [
      { seat: 0, card: c("spades", 14) }, // trump ace
      { seat: 1, card: c("spades", 11) }, // trump jack - highest trump card
      { seat: 2, card: c("spades", 10) },
      { seat: 3, card: c("clubs", 9) },
    ];
    expect(trickWinner(trick, "hokum", "spades")).toBe(1);
  });

  it("works on a partial (in-progress) trick, not just a completed 4-card one", () => {
    const partial: PlayedCard[] = [{ seat: 0, card: c("hearts", 9) }];
    expect(trickWinner(partial, "sun", null)).toBe(0);
  });
});

describe("legalPlays", () => {
  it("must follow the led suit when holding one, in both Sun and Hokum", () => {
    const hand = [c("hearts", 9), c("hearts", 13), c("spades", 14)];
    const trick: PlayedCard[] = [{ seat: 3, card: c("hearts", 10) }];
    expect(legalPlays(0, hand, trick, "sun", null)).toEqual([c("hearts", 9), c("hearts", 13)]);
    expect(legalPlays(0, hand, trick, "hokum", "spades")).toEqual([c("hearts", 9), c("hearts", 13)]);
  });

  it("Sun, void of led suit: any card is legal", () => {
    const hand = [c("spades", 7), c("clubs", 14)];
    const trick: PlayedCard[] = [{ seat: 3, card: c("hearts", 10) }];
    expect(legalPlays(0, hand, trick, "sun", null)).toEqual(hand);
  });

  it("Hokum, void of led suit and void of trump too: any card is legal", () => {
    const hand = [c("clubs", 7), c("clubs", 14)];
    const trick: PlayedCard[] = [{ seat: 3, card: c("hearts", 10) }];
    expect(legalPlays(0, hand, trick, "hokum", "spades")).toEqual(hand);
  });

  it("Hokum, void of led suit, holding trump, nothing trumped yet: any trump is legal", () => {
    const hand = [c("spades", 7), c("spades", 11), c("clubs", 9)];
    const trick: PlayedCard[] = [{ seat: 3, card: c("hearts", 10) }];
    expect(legalPlays(0, hand, trick, "hokum", "spades")).toEqual([c("spades", 7), c("spades", 11)]);
  });

  it("Hokum, void of led suit, must overtrump the highest trump played so far", () => {
    const hand = [c("spades", 7), c("spades", 11), c("clubs", 9)]; // low trump, jack of trump (highest), off-suit
    const trick: PlayedCard[] = [
      { seat: 3, card: c("hearts", 10) }, // led suit
      { seat: 0, card: c("spades", 13) }, // partner-of-3's opponent already trumped with King
    ];
    // Seat 1 (partner of seat 3, opponent of seat 0) is void of hearts, must beat the King of trump.
    expect(legalPlays(1, hand, trick, "hokum", "spades")).toEqual([c("spades", 11)]); // only the Jack beats a King of trump
  });

  it("Hokum, void of led suit, no higher trump available: any trump (including a low one) is legal", () => {
    const hand = [c("spades", 7), c("clubs", 9)]; // only a low trump
    const trick: PlayedCard[] = [
      { seat: 3, card: c("hearts", 10) },
      { seat: 0, card: c("spades", 11) }, // Jack of trump already down - unbeatable
    ];
    expect(legalPlays(1, hand, trick, "hokum", "spades")).toEqual([c("spades", 7)]);
  });

  it("Hokum, void of led suit, but partner is currently winning: no obligation to trump", () => {
    const hand = [c("spades", 7), c("clubs", 9)];
    const trick: PlayedCard[] = [
      { seat: 3, card: c("hearts", 10) },
      { seat: 0, card: c("hearts", 14) }, // seat 0 (partner of seat 2) currently winning with the Ace
    ];
    // Seat 2's partner is seat 0, who is winning - seat 2 may discard freely.
    expect(legalPlays(2, hand, trick, "hokum", "spades")).toEqual(hand);
  });

  it("isLegalPlay matches legalPlays", () => {
    const hand = [c("hearts", 9), c("spades", 14)];
    const trick: PlayedCard[] = [{ seat: 3, card: c("hearts", 10) }];
    expect(isLegalPlay(0, hand, trick, "sun", null, c("hearts", 9))).toBe(true);
    expect(isLegalPlay(0, hand, trick, "sun", null, c("spades", 14))).toBe(false); // must follow suit
  });
});
