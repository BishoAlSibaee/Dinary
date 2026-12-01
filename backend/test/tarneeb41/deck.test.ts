import { describe, expect, it } from "vitest";
import { RANKS, SUITS, cardId } from "@dinari/shared";
import { freshDeck, shuffle } from "../../src/games/tarneeb41/deck";

describe("freshDeck", () => {
  it("has 52 unique cards covering every suit and rank exactly once", () => {
    const deck = freshDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map(cardId)).size).toBe(52);
    for (const suit of SUITS) {
      expect(deck.filter((c) => c.suit === suit)).toHaveLength(RANKS.length);
    }
  });
});

describe("shuffle", () => {
  it("keeps the same multiset of cards", () => {
    const deck = freshDeck();
    const shuffled = shuffle(deck, () => 0.42);
    expect(shuffled).toHaveLength(52);
    expect(new Set(shuffled.map(cardId))).toEqual(new Set(deck.map(cardId)));
  });

  it("is deterministic for a given rng", () => {
    const a = shuffle([1, 2, 3, 4, 5], () => 0.5);
    const b = shuffle([1, 2, 3, 4, 5], () => 0.5);
    expect(a).toEqual(b);
  });

  it("does not mutate the input array", () => {
    const input = [1, 2, 3];
    shuffle(input, () => 0.9);
    expect(input).toEqual([1, 2, 3]);
  });
});
