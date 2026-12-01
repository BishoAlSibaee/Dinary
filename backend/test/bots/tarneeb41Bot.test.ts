import { describe, expect, it } from "vitest";
import { cardId, type Card, type Suit } from "@dinari/shared";
import { botBid, botCardChoice } from "../../src/bots/tarneeb41Bot";
import { Tarneeb41Engine } from "../../src/games/tarneeb41/engine";
import { MAX_BID, MIN_BID } from "../../src/games/tarneeb41/bidding";
import { freshDeck } from "../../src/games/tarneeb41/deck";

const noMistake = () => 1; // 1 is never < any difficulty's mistake chance

/** Mirrors the engine's own trick-comparison rule, for independently checking bot choices. */
function wouldWin(candidate: Card, current: Card, trump: Suit): boolean {
  const candidateTrump = candidate.suit === trump;
  const currentTrump = current.suit === trump;
  if (candidateTrump !== currentTrump) return candidateTrump;
  if (candidate.suit !== current.suit) return false;
  return candidate.rank > current.rank;
}

describe("botBid", () => {
  it("always stays within [MIN_BID, MAX_BID]", () => {
    const hands: Card[][] = [
      [], // degenerate, but the formula should still clamp
      Array.from({ length: 13 }, (_, i) => ({ suit: "spades", rank: (2 + i) as Card["rank"] })),
    ];
    for (const hand of hands) {
      const v = botBid(hand, "spades", { difficulty: "hard", rng: noMistake });
      expect(v).toBeGreaterThanOrEqual(MIN_BID);
      expect(v).toBeLessThanOrEqual(MAX_BID);
    }
  });

  it("bids higher for a hand full of trumps and honours than a weak hand", () => {
    const strong: Card[] = [
      { suit: "spades", rank: 14 },
      { suit: "spades", rank: 13 },
      { suit: "spades", rank: 12 },
      { suit: "spades", rank: 11 },
      { suit: "hearts", rank: 14 },
    ];
    const weak: Card[] = [
      { suit: "hearts", rank: 2 },
      { suit: "diamonds", rank: 3 },
      { suit: "clubs", rank: 4 },
    ];
    const strongBid = botBid(strong, "spades", { difficulty: "hard", rng: noMistake });
    const weakBid = botBid(weak, "spades", { difficulty: "hard", rng: noMistake });
    expect(strongBid).toBeGreaterThan(weakBid);
  });

  it("on 'hard', never takes the random-mistake path even when rng favours it", () => {
    const hand: Card[] = [{ suit: "hearts", rank: 2 }];
    // rng() = 0 would trigger a mistake on easy/medium (chance > 0), but hard's chance is 0.
    expect(botBid(hand, "spades", { difficulty: "hard", rng: () => 0 })).toBe(MIN_BID);
  });

  it("on 'easy', an unlucky rng roll produces a uniformly-picked bid, not the heuristic one", () => {
    const strongHand: Card[] = Array.from({ length: 13 }, () => ({ suit: "spades", rank: 14 }) as Card);
    // rng()=0 both triggers the mistake and picks index 0 of the random range -> MIN_BID,
    // even though the heuristic would clamp this hand to MAX_BID.
    expect(botBid(strongHand, "spades", { difficulty: "easy", rng: () => 0 })).toBe(MIN_BID);
  });
});

describe("botCardChoice", () => {
  function biddedGame(dealer: 0 = 0) {
    const engine = new Tarneeb41Engine({ dealer, deckProvider: () => freshDeck() });
    for (const [seat, bid] of [[1, 3], [2, 3], [3, 3], [0, 3]] as const) engine.placeBid(seat, bid);
    return engine;
  }

  it("always returns one of the currently legal moves", () => {
    const engine = biddedGame();
    const seat = engine.turnToPlay!;
    const choice = botCardChoice(engine, seat, { difficulty: "hard", rng: noMistake });
    expect(engine.legalMoves(seat).map(cardId)).toContain(cardId(choice));
  });

  it("avoids leading with trump when a non-trump card is available", () => {
    const engine = biddedGame();
    const seat = engine.turnToPlay!;
    const trump = engine.snapshot().trump!;
    const hasNonTrump = engine.legalMoves(seat).some((c) => c.suit !== trump);
    const choice = botCardChoice(engine, seat, { difficulty: "hard", rng: noMistake });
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

    const choice = botCardChoice(engine, seat, { difficulty: "hard", rng: noMistake });
    expect(cardId(choice)).toBe(cardId(expected));
  });

  it("throws if it isn't the given seat's turn", () => {
    const engine = biddedGame();
    const notTheirTurn = ((engine.turnToPlay! + 1) % 4) as 0 | 1 | 2 | 3;
    expect(() => botCardChoice(engine, notTheirTurn, { difficulty: "hard", rng: noMistake })).toThrow();
  });
});
