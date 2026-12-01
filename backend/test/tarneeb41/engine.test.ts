import { describe, expect, it } from "vitest";
import { RANKS, cardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { Tarneeb41Engine } from "../../src/games/tarneeb41/engine";
import { biddingOrder } from "../../src/games/tarneeb41/bidding";
import { freshDeck } from "../../src/games/tarneeb41/deck";

/**
 * Builds a 52-card deck that deals exactly `handsBySeat[seat]` to each seat
 * for the given dealer, by replaying the same round-robin the engine uses.
 */
function stackedDeck(dealer: SeatIndex, handsBySeat: Record<SeatIndex, Card[]>): Card[] {
  const order = biddingOrder(dealer);
  const deck: Card[] = [];
  for (let k = 0; k < 13; k++) {
    for (const seat of order) deck.push(handsBySeat[seat][k]);
  }
  return deck;
}

/** One player holds an entire suit; useful to make a trick's winner predictable. */
function oneSuitPerSeat(suitBySeat: Record<SeatIndex, Suit>): Record<SeatIndex, Card[]> {
  const hands = {} as Record<SeatIndex, Card[]>;
  for (const seat of [0, 1, 2, 3] as const) {
    hands[seat] = RANKS.map((rank) => ({ suit: suitBySeat[seat], rank }));
  }
  return hands;
}

/**
 * Plays out every remaining trick using whatever the engine reports as
 * legal, advancing past each completed trick (turnToPlay goes null once a
 * trick's 4th card lands, until advanceAfterTrick() is called - see RULES.md).
 */
function playOutHand(engine: Tarneeb41Engine): void {
  while (engine.snapshot().phase === "playing") {
    const seat = engine.turnToPlay;
    if (seat === null) {
      engine.advanceAfterTrick();
      continue;
    }
    const card = engine.legalMoves(seat)[0];
    engine.playCard(seat, cardId(card));
  }
}

describe("Tarneeb41Engine - dealing", () => {
  it("deals 13 unique cards to each seat and reveals the dealer's last card", () => {
    const deck = freshDeck();
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => deck });
    const snap = engine.snapshot();

    for (const seat of [0, 1, 2, 3] as const) expect(snap.hands[seat]).toHaveLength(13);
    const all = Object.values(snap.hands).flat();
    expect(new Set(all.map(cardId)).size).toBe(52);

    // dealer (seat 0) receives deck[3], deck[7], ..., deck[51] - the last is the revealed card.
    expect(snap.revealedCard).toEqual(deck[51]);
    expect(snap.trump).toBe("spades"); // deck[51] is a club (see deck.ts suit order)
  });

  it("starts in the bidding phase, right of the dealer first", () => {
    const engine = new Tarneeb41Engine({ dealer: 2, deckProvider: () => freshDeck() });
    expect(engine.snapshot().phase).toBe("bidding");
    expect(engine.snapshot().biddingOrder).toEqual([3, 0, 1, 2]);
    expect(engine.nextToBid).toBe(3);
  });
});

describe("Tarneeb41Engine - bidding", () => {
  it("enforces turn order and bid value bounds", () => {
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => engine.placeBid(0, 5)).toThrow("not_your_turn"); // dealer bids last
    expect(() => engine.placeBid(1, 1)).toThrow("invalid_bid_value"); // below MIN_BID
    expect(() => engine.placeBid(1, 11)).toThrow("invalid_bid_value"); // above MAX_BID
    engine.placeBid(1, 5);
    expect(engine.nextToBid).toBe(2);
  });

  it("redeals with the same dealer and a fresh trump when the bid sum is under 11", () => {
    const decks = [freshDeck(), freshDeck().reverse()];
    let calls = 0;
    const engine = new Tarneeb41Engine({ dealer: 1, deckProvider: () => decks[calls++] });
    const firstHands = engine.snapshot().hands;

    for (const [seat, bid] of [[2, 2], [3, 2], [0, 2], [1, 2]] as const) {
      engine.placeBid(seat, bid);
    }

    const snap = engine.snapshot();
    expect(calls).toBe(2); // redealt once
    expect(snap.phase).toBe("bidding"); // back to bidding, not playing
    expect(snap.dealer).toBe(1); // same dealer
    expect(snap.bids).toEqual({});
    expect(snap.hands[2]).not.toEqual(firstHands[2]); // a genuinely new deal
  });

  it("moves to the playing phase once the bid sum reaches 11, first bidder leads", () => {
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => freshDeck() });
    for (const [seat, bid] of [[1, 3], [2, 3], [3, 3], [0, 3]] as const) {
      engine.placeBid(seat, bid);
    }
    const snap = engine.snapshot();
    expect(snap.phase).toBe("playing");
    expect(snap.turnToPlay).toBe(1); // seat right of the dealer bid (and leads) first
  });
});

describe("Tarneeb41Engine - trick play", () => {
  function biddedGame() {
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => freshDeck() });
    for (const [seat, bid] of [[1, 3], [2, 3], [3, 3], [0, 3]] as const) {
      engine.placeBid(seat, bid);
    }
    return engine;
  }

  it("rejects playing out of turn and cards not held", () => {
    const engine = biddedGame();
    const leader = engine.turnToPlay!;
    const other = ((leader + 1) % 4) as SeatIndex;
    expect(() => engine.playCard(other, "hearts-2")).toThrow("not_your_turn");

    // Any card from another seat's hand is guaranteed not to be in the leader's.
    const notInLeadersHand = cardId(engine.snapshot().hands[other][0]);
    expect(() => engine.playCard(leader, notInLeadersHand)).toThrow("card_not_in_hand");
  });

  it("enforces the follow-suit rule", () => {
    const engine = biddedGame();
    const leader = engine.turnToPlay!;
    const leadCard = engine.legalMoves(leader)[0];
    engine.playCard(leader, cardId(leadCard));

    const next = engine.turnToPlay!;
    const hand = engine.snapshot().hands[next];
    const sameSuit = hand.find((c) => c.suit === leadCard.suit);
    const offSuit = hand.find((c) => c.suit !== leadCard.suit);
    expect(sameSuit, "test setup expects a mixed hand").toBeDefined();
    expect(offSuit, "test setup expects a mixed hand").toBeDefined();

    expect(() => engine.playCard(next, cardId(offSuit!))).toThrow("must_follow_suit");
    expect(engine.legalMoves(next).map(cardId)).not.toContain(cardId(offSuit!));
  });

  it("lets a void player discard or trump freely, and trump beats the led suit", () => {
    // seat1=hearts, seat2=spades, seat3=diamonds, seat0(dealer)=clubs -> trump = spades.
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => stackedDeck(0, hands) });
    expect(engine.snapshot().trump).toBe("spades");
    for (const [seat, bid] of [[1, 3], [2, 2], [3, 3], [0, 3]] as const) engine.placeBid(seat, bid);

    engine.playCard(1, "hearts-14"); // leader plays the ace of hearts
    engine.playCard(2, "spades-2"); // void in hearts, plays their only suit: trump
    engine.playCard(3, "diamonds-14");
    engine.playCard(0, "clubs-14");

    // The completed trick stays visible and no one can play until it's acknowledged.
    const justCompleted = engine.snapshot();
    expect(justCompleted.tricksWon[2]).toBe(1); // lowest trump still beats a non-trump ace
    expect(justCompleted.currentTrick).toHaveLength(4);
    expect(justCompleted.turnToPlay).toBeNull();
    expect(() => engine.playCard(2, "spades-3")).toThrow("not_your_turn");

    engine.advanceAfterTrick();
    const snap = engine.snapshot();
    expect(snap.currentTrick).toEqual([]);
    expect(snap.turnToPlay).toBe(2); // trick winner leads next
  });

  it("refuses advanceAfterTrick before a trick is actually complete", () => {
    const engine = biddedGame();
    expect(() => engine.advanceAfterTrick()).toThrow("trick_not_complete");
  });

  it("plays a full hand, scores it per player, and reaches match_over on a clean win", () => {
    // Same single-suit-per-seat setup: seat2 (spades = trump) wins all 13 tricks.
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new Tarneeb41Engine({
      dealer: 0,
      deckProvider: () => stackedDeck(0, hands),
      // seat2 + seat0 are partners (team 0); seed them just under the win line.
      scores: { 0: 5, 1: 0, 2: 39, 3: 0 },
    });

    // Bids sum to 4+2+4+2=12 (>=11): seat2 bids exactly what it will make (2, doubling not
    // reached), everyone else bids something they're guaranteed to miss (0 tricks).
    engine.placeBid(1, 4);
    engine.placeBid(2, 2);
    engine.placeBid(3, 4);
    engine.placeBid(0, 2);

    playOutHand(engine);
    const snap = engine.snapshot();

    expect(snap.tricksWon).toEqual({ 0: 0, 1: 0, 2: 13, 3: 0 });
    expect(snap.scores[2]).toBe(39 + 2); // met the bid of 2 (no doubling below 7)
    expect(snap.scores[0]).toBe(5 - 2); // dealer bid 2, took 0 tricks: loses the bid value
    expect(snap.scores[2]).toBeGreaterThanOrEqual(41);
    expect(snap.scores[0]).toBeGreaterThan(0); // partner must stay positive to actually win
    expect(snap.phase).toBe("match_over");
    expect(snap.winner).toBe(0); // team of seats 0+2
  });

  it("keeps the 13th trick's cards visible (phase still 'playing') until advanceAfterTrick scores the hand", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => stackedDeck(0, hands) });
    for (const [seat, bid] of [[1, 4], [2, 2], [3, 4], [0, 2]] as const) engine.placeBid(seat, bid);

    // Play all 13 tricks, advancing past the first 12, but stop right after
    // the 13th trick's 4th card instead of calling advanceAfterTrick.
    while (true) {
      const seat = engine.turnToPlay;
      if (seat === null) {
        if (engine.snapshot().hands[0].length === 0 && engine.snapshot().currentTrick.length === 4) break;
        engine.advanceAfterTrick();
        continue;
      }
      engine.playCard(seat, cardId(engine.legalMoves(seat)[0]));
    }

    const justFinishedPlay = engine.snapshot();
    expect(justFinishedPlay.phase).toBe("playing"); // not scored yet
    expect(justFinishedPlay.currentTrick).toHaveLength(4);
    expect(justFinishedPlay.scores[2]).toBe(0); // hand not scored yet either

    engine.advanceAfterTrick();
    expect(engine.snapshot().phase).toBe("hand_over");
    expect(engine.snapshot().scores[2]).toBeGreaterThan(0);
  });

  it("moves to hand_over (not match_over) and lets startNextHand rotate the dealer", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => stackedDeck(0, hands) });
    for (const [seat, bid] of [[1, 4], [2, 2], [3, 4], [0, 2]] as const) engine.placeBid(seat, bid);

    playOutHand(engine);
    expect(engine.snapshot().phase).toBe("hand_over");
    expect(() => engine.playCard(2, "spades-2")).toThrow("not_playing_phase");

    engine.startNextHand();
    const snap = engine.snapshot();
    expect(snap.phase).toBe("bidding");
    expect(snap.dealer).toBe(1); // rotated from 0
    expect(snap.tricksWon).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 }); // fresh hand
  });

  it("refuses startNextHand outside of hand_over", () => {
    const engine = new Tarneeb41Engine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => engine.startNextHand()).toThrow("hand_not_over");
  });
});
