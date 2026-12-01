import { describe, expect, it } from "vitest";
import type { PlayedCard } from "../../src/games/trix/trick";
import { trickPenalty } from "../../src/games/trix/scoring";

const play = (seat: 0 | 1 | 2 | 3, suit: "hearts" | "spades" | "diamonds" | "clubs", rank: number): PlayedCard => ({
  seat,
  card: { suit, rank: rank as PlayedCard["card"]["rank"] },
});

describe("trickPenalty", () => {
  it("لطوش: flat penalty regardless of contents", () => {
    const trick = [play(0, "clubs", 2), play(1, "clubs", 5), play(2, "clubs", 9), play(3, "clubs", 3)];
    expect(trickPenalty("lawtoosh", trick)).toBe(15);
  });

  it("دينار: 10 per diamond card in the trick, zero with none", () => {
    const noDiamonds = [play(0, "clubs", 2), play(1, "clubs", 5), play(2, "clubs", 9), play(3, "clubs", 3)];
    expect(trickPenalty("diamonds", noDiamonds)).toBe(0);

    const oneDiamond = [play(0, "clubs", 2), play(1, "diamonds", 5), play(2, "clubs", 9), play(3, "clubs", 3)];
    expect(trickPenalty("diamonds", oneDiamond)).toBe(10);

    // Two players void in the led suit can each dump a diamond in the same trick.
    const twoDiamonds = [play(0, "clubs", 2), play(1, "diamonds", 5), play(2, "diamonds", 9), play(3, "clubs", 3)];
    expect(trickPenalty("diamonds", twoDiamonds)).toBe(20);
  });

  it("بنات: 25 per queen (rank 12) in the trick", () => {
    const oneQueen = [play(0, "clubs", 12), play(1, "hearts", 5), play(2, "spades", 9), play(3, "clubs", 3)];
    expect(trickPenalty("queens", oneQueen)).toBe(25);

    const twoQueens = [play(0, "clubs", 12), play(1, "hearts", 12), play(2, "spades", 9), play(3, "clubs", 3)];
    expect(trickPenalty("queens", twoQueens)).toBe(50);
  });

  it("ختيار الكبا: 75 only if the king of hearts is present", () => {
    const withoutIt = [play(0, "clubs", 13), play(1, "hearts", 5), play(2, "spades", 9), play(3, "clubs", 3)];
    expect(trickPenalty("kingOfHearts", withoutIt)).toBe(0);

    const withIt = [play(0, "clubs", 2), play(1, "hearts", 13), play(2, "spades", 9), play(3, "clubs", 3)];
    expect(trickPenalty("kingOfHearts", withIt)).toBe(75);
  });
});
