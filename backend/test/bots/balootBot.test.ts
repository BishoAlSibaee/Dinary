import { describe, expect, it } from "vitest";
import { cardId, type Card, type SeatIndex } from "@dinari/shared";
import { chooseBalootBid, chooseBalootCard } from "../../src/bots/balootBot";
import { BalootEngine } from "../../src/games/baloot/engine";
import { biddingOrder } from "../../src/games/baloot/bidding";
import { BALOOT_RANKS, freshDeck } from "../../src/games/baloot/deck";

const SEATS: SeatIndex[] = [0, 1, 2, 3];
const noMistake = () => 1; // never below any difficulty's mistake chance

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

describe("chooseBalootBid", () => {
  it("calls Hokum with a strong hand in the exposed suit", () => {
    const strongSpades = [c("spades", 11), c("spades", 9), c("spades", 14), c("hearts", 7), c("clubs", 8)];
    const choice = chooseBalootBid(strongSpades, ["pass", "hokum", "sun"], "spades", 1, { difficulty: "hard", rng: noMistake });
    expect(choice).toEqual({ call: "hokum", suit: "spades" });
  });

  it("falls back to Sun with a strong hand spread across suits when Hokum isn't worth it", () => {
    const strongMixed = [c("hearts", 14), c("spades", 14), c("diamonds", 11), c("clubs", 9), c("hearts", 9)];
    const choice = chooseBalootBid(strongMixed, ["pass", "hokum", "sun"], "clubs", 1, { difficulty: "hard", rng: noMistake });
    expect(choice.call).toBe("sun");
  });

  it("passes with a weak hand and no Kawesh available", () => {
    const weak = [c("hearts", 8), c("spades", 7), c("diamonds", 12), c("clubs", 13), c("hearts", 10)];
    const choice = chooseBalootBid(weak, ["pass", "hokum", "sun"], "clubs", 1, { difficulty: "hard", rng: noMistake });
    expect(choice).toEqual({ call: "pass" });
  });

  it("picks Kawesh when eligible and offered, over passing", () => {
    const weak = [c("hearts", 8), c("spades", 7), c("diamonds", 9), c("clubs", 7), c("hearts", 9)];
    const choice = chooseBalootBid(weak, ["pass", "hokum", "sun", "kawesh"], "clubs", 1, { difficulty: "hard", rng: noMistake });
    expect(choice).toEqual({ call: "kawesh" });
  });

  it("round 2 Hokum picks the bot's own best suit, not the exposed card's", () => {
    const strongHearts = [c("hearts", 11), c("hearts", 9), c("hearts", 14), c("spades", 7), c("clubs", 8)];
    const choice = chooseBalootBid(strongHearts, ["pass", "hokum", "sun"], "clubs", 2, { difficulty: "hard", rng: noMistake });
    expect(choice).toEqual({ call: "hokum", suit: "hearts" });
  });

  it("always returns one of the legal calls when forced into a mistake", () => {
    const hand = [c("hearts", 7), c("spades", 8), c("diamonds", 9), c("clubs", 10), c("hearts", 11)];
    const choice = chooseBalootBid(hand, ["pass", "sun"], "clubs", 1, { difficulty: "easy", rng: () => 0 });
    expect(["pass", "sun"]).toContain(choice.call);
  });
});

/** Builds a 32-card deck that deals exactly `finalHands` to each seat (see test/baloot/engine.test.ts for the full explanation). */
function stackedDeck(dealer: SeatIndex, finalHands: Record<SeatIndex, Card[]>, recipient: SeatIndex): Card[] {
  const order = biddingOrder(dealer);
  const deck: Card[] = [];
  for (const seat of order) deck.push(...finalHands[seat].slice(0, 3));
  for (const seat of order) deck.push(...finalHands[seat].slice(3, 5));
  deck.push(...finalHands[recipient].slice(5, 8));
  for (const seat of SEATS) {
    if (seat === recipient) continue;
    deck.push(...finalHands[seat].slice(5, 8));
  }
  return deck;
}

function oneSuitPerSeat(suitBySeat: Record<SeatIndex, Card["suit"]>): Record<SeatIndex, Card[]> {
  const hands = {} as Record<SeatIndex, Card[]>;
  for (const seat of SEATS) hands[seat] = BALOOT_RANKS.map((rank) => ({ suit: suitBySeat[seat], rank }));
  return hands;
}

describe("chooseBalootCard", () => {
  it("always returns a legal move", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 1) });
    engine.placeBid(1, "sun");

    const seat = engine.turnToPlay!;
    const choice = chooseBalootCard(engine, seat, { difficulty: "hard", rng: noMistake });
    expect(engine.legalMoves(seat).map(cardId)).toContain(cardId(choice));
  });

  it("wins as cheaply as possible when it's the last to play and can win", () => {
    // Sun, no trump: seat0 holds Ace+10 of hearts; the trick already has a King led.
    // The Ace would win but is overkill - the 10 (Sun value 10) already beats the King.
    const hands: Record<SeatIndex, Card[]> = {
      0: [c("hearts", 10), c("hearts", 14), c("clubs", 7), c("clubs", 8), c("clubs", 9), c("clubs", 10), c("clubs", 11), c("clubs", 12)],
      1: [c("hearts", 13), c("spades", 7), c("spades", 8), c("spades", 9), c("spades", 10), c("spades", 11), c("spades", 12), c("spades", 13)],
      2: [c("hearts", 7), c("diamonds", 7), c("diamonds", 8), c("diamonds", 9), c("diamonds", 10), c("diamonds", 11), c("diamonds", 12), c("diamonds", 13)],
      3: [c("hearts", 8), c("clubs", 13), c("clubs", 14), c("diamonds", 14), c("spades", 14), c("hearts", 9), c("hearts", 11), c("hearts", 12)],
    };
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 1) });
    engine.placeBid(1, "sun");

    // order(dealer=0) = [1,2,3,0]: seat1 leads, then seat2, seat3, seat0 (last).
    engine.playCard(1, "hearts-13"); // King led
    engine.playCard(2, "hearts-7");
    engine.playCard(3, "hearts-8");

    expect(engine.turnToPlay).toBe(0);
    const choice = chooseBalootCard(engine, 0, { difficulty: "hard", rng: noMistake });
    expect(cardId(choice)).toBe("hearts-10"); // cheapest winning card, not the Ace
  });

  it("throws if there are no legal moves (not this seat's turn)", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => chooseBalootCard(engine, 2, { difficulty: "hard", rng: noMistake })).toThrow();
  });
});
