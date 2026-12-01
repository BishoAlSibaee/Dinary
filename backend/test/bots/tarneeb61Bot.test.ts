import { describe, expect, it } from "vitest";
import { cardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { bestSuit, chooseTarneeb61Bid, chooseTarneeb61Card, chooseTarneeb61Trump } from "../../src/bots/tarneeb61Bot";
import { Tarneeb61Engine } from "../../src/games/tarneeb61/engine";
import { MAX_BID, MIN_BID } from "../../src/games/tarneeb61/bidding";
import { freshDeck } from "../../src/games/tarneeb61/deck";

const SEATS: SeatIndex[] = [0, 1, 2, 3];
const noMistake = () => 1; // never below any difficulty's mistake chance

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

/** Mirrors the engine's own trick-comparison rule, for independently checking bot choices. */
function wouldWin(candidate: Card, current: Card, trump: Suit): boolean {
  const candidateTrump = candidate.suit === trump;
  const currentTrump = current.suit === trump;
  if (candidateTrump !== currentTrump) return candidateTrump;
  if (candidate.suit !== current.suit) return false;
  return candidate.rank > current.rank;
}

describe("bestSuit / chooseTarneeb61Trump", () => {
  it("picks the longest suit as the would-be (and actual) trump", () => {
    const hand = [c("spades", 7), c("spades", 8), c("spades", 9), c("hearts", 14), c("clubs", 2)];
    expect(bestSuit(hand)).toBe("spades");
    expect(chooseTarneeb61Trump(hand)).toBe("spades");
  });
});

describe("chooseTarneeb61Bid", () => {
  it("passes on a weak, short, low hand when the table is already at a reasonable bid", () => {
    const weak = [c("hearts", 2), c("diamonds", 3), c("clubs", 4), c("spades", 5), c("hearts", 6), c("diamonds", 6)];
    expect(chooseTarneeb61Bid(weak, MIN_BID, { difficulty: "hard", rng: noMistake })).toBe("pass");
  });

  it("opens at MIN_BID on a strong hand when nobody has bid yet (currentHighestBid = 0)", () => {
    const strong = Array.from({ length: 7 }, () => c("spades", 14)); // long suit, all high cards (rank is nominal here)
    const bid = chooseTarneeb61Bid(strong, 0, { difficulty: "hard", rng: noMistake });
    expect(bid).not.toBe("pass");
    expect(bid).toBeGreaterThanOrEqual(MIN_BID);
  });

  it("raises by the minimum amount above the current highest bid, never jumping straight to its ceiling", () => {
    const strong = [
      c("spades", 14),
      c("spades", 13),
      c("spades", 12),
      c("spades", 11),
      c("spades", 10),
      c("spades", 9),
      c("spades", 8),
      c("hearts", 14),
      c("clubs", 14),
    ];
    const bid = chooseTarneeb61Bid(strong, 8, { difficulty: "hard", rng: noMistake });
    expect(bid).toBe(9); // minimal raise over 8, not jumping to MAX_BID
  });

  it("passes once the table has already exceeded what it thinks its hand is worth", () => {
    const modest = [c("spades", 9), c("spades", 8), c("hearts", 11), c("clubs", 2), c("diamonds", 3)];
    expect(chooseTarneeb61Bid(modest, MAX_BID - 1, { difficulty: "hard", rng: noMistake })).toBe("pass");
  });

  it("never bids above MAX_BID", () => {
    const strong = Array.from({ length: 10 }, () => c("spades", 14));
    expect(chooseTarneeb61Bid(strong, MAX_BID, { difficulty: "hard", rng: noMistake })).toBe("pass");
  });
});

describe("chooseTarneeb61Card", () => {
  function biddedGame() {
    // A real shuffled deck gives every seat a mixed hand (unlike a one-suit-per-seat
    // setup), which is what makes "avoids leading with trump" and "follows suit"
    // meaningful here - trump is just a declared suit, independent of hand content.
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, 8);
    engine.placeBid(2, "pass");
    engine.placeBid(3, "pass");
    engine.placeBid(0, "pass");
    engine.nameTrump(1, "spades");
    return engine;
  }

  it("always returns one of the currently legal moves", () => {
    const engine = biddedGame();
    const seat = engine.turnToPlay!;
    const choice = chooseTarneeb61Card(engine, seat, { difficulty: "hard", rng: noMistake });
    expect(engine.legalMoves(seat).map(cardId)).toContain(cardId(choice));
  });

  it("avoids leading with trump when a non-trump card is available", () => {
    const engine = biddedGame();
    const seat = engine.turnToPlay!;
    const trump = engine.snapshot().trump!;
    const hasNonTrump = engine.legalMoves(seat).some((c) => c.suit !== trump);
    const choice = chooseTarneeb61Card(engine, seat, { difficulty: "hard", rng: noMistake });
    if (hasNonTrump) expect(choice.suit).not.toBe(trump);
  });

  it("plays the cheapest card that wins the trick so far, when one exists", () => {
    const engine = biddedGame();
    const leader = engine.turnToPlay!;
    const leadCard = engine.legalMoves(leader)[0];
    engine.playCard(leader, cardId(leadCard));

    const seat = engine.turnToPlay!;
    const trump = engine.snapshot().trump!;
    const moves = engine.legalMoves(seat);
    const winners = moves.filter((c) => wouldWin(c, leadCard, trump)).sort((a, b) => a.rank - b.rank);
    const expected = winners[0] ?? [...moves].sort((a, b) => a.rank - b.rank)[0];

    const choice = chooseTarneeb61Card(engine, seat, { difficulty: "hard", rng: noMistake });
    expect(cardId(choice)).toBe(cardId(expected));
  });

  it("throws if there are no legal moves (not this seat's turn)", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => chooseTarneeb61Card(engine, 2, { difficulty: "hard", rng: noMistake })).toThrow();
  });
});
