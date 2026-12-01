import { describe, expect, it } from "vitest";
import { RANKS, cardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { Tarneeb61Engine } from "../../src/games/tarneeb61/engine";
import { biddingOrder } from "../../src/games/tarneeb61/bidding";
import { freshDeck } from "../../src/games/tarneeb61/deck";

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

function playOutHand(engine: Tarneeb61Engine): void {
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

describe("Tarneeb61Engine - dealing", () => {
  it("deals 13 unique cards to each seat, no card revealed, starts in bidding right of the dealer", () => {
    const engine = new Tarneeb61Engine({ dealer: 2, deckProvider: () => freshDeck() });
    const snap = engine.snapshot();

    for (const seat of [0, 1, 2, 3] as const) expect(snap.hands[seat]).toHaveLength(13);
    const all = Object.values(snap.hands).flat();
    expect(new Set(all.map(cardId)).size).toBe(52);

    expect(snap.phase).toBe("bidding");
    expect(snap.trump).toBeNull(); // no dealer-reveal in this variant (RULES.md)
    expect(snap.biddingOrder).toEqual([3, 0, 1, 2]);
    expect(snap.nextToBid).toBe(3);
  });
});

describe("Tarneeb61Engine - bidding (competitive auction)", () => {
  it("enforces turn order and bid value bounds", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => engine.placeBid(0, 8)).toThrow("not_your_turn"); // dealer bids last
    expect(() => engine.placeBid(1, 6)).toThrow("invalid_bid_value"); // below MIN_BID
    expect(() => engine.placeBid(1, 14)).toThrow("invalid_bid_value"); // above MAX_BID
    engine.placeBid(1, 7);
    expect(engine.nextToBid).toBe(2);
  });

  it("rejects a bid that doesn't strictly beat the current highest", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, 8);
    expect(() => engine.placeBid(2, 8)).toThrow("bid_too_low"); // repeat not allowed
    expect(() => engine.placeBid(2, 7)).toThrow("bid_too_low"); // lower not allowed
    engine.placeBid(2, 9); // strictly higher is fine
    expect(engine.nextToBid).toBe(3);
  });

  it("redeals with the same dealer when all four pass with no bid at all", () => {
    const decks = [freshDeck(), freshDeck().reverse()];
    let calls = 0;
    const engine = new Tarneeb61Engine({ dealer: 1, deckProvider: () => decks[calls++] });
    const firstHands = engine.snapshot().hands;

    for (const seat of [2, 3, 0, 1] as const) engine.placeBid(seat, "pass");

    const snap = engine.snapshot();
    expect(calls).toBe(2); // redealt once
    expect(snap.phase).toBe("bidding");
    expect(snap.dealer).toBe(1); // same dealer
    expect(snap.passed).toEqual({ 0: false, 1: false, 2: false, 3: false }); // fresh auction
    expect(snap.hands[2]).not.toEqual(firstHands[2]); // a genuinely new deal
  });

  it("ends the auction the instant only one non-passed seat remains, even mid-cycle", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    // order is [1,2,3,0]
    engine.placeBid(1, "pass");
    engine.placeBid(2, 8);
    engine.placeBid(3, "pass");
    engine.placeBid(0, "pass"); // only seat 2 remains active -> auction ends right here, seat 2 need not act again

    const snap = engine.snapshot();
    expect(snap.phase).toBe("naming_trump");
    expect(snap.bidderSeat).toBe(2);
    expect(snap.contract).toBe(8);
    expect(snap.nextToBid).toBeNull();
  });

  it("lets the sole remaining bidder keep being outbid and re-bid across multiple laps", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    // order is [1,2,3,0]
    engine.placeBid(1, 7);
    engine.placeBid(2, 8);
    engine.placeBid(3, "pass");
    engine.placeBid(0, "pass");
    // back around to seat 1 (2 and 1 still active)
    expect(engine.nextToBid).toBe(1);
    engine.placeBid(1, 9);
    expect(engine.nextToBid).toBe(2);
    engine.placeBid(2, "pass");

    const snap = engine.snapshot();
    expect(snap.phase).toBe("naming_trump");
    expect(snap.bidderSeat).toBe(1);
    expect(snap.contract).toBe(9);
  });

  it("lets the last untouched seat still bid (or pass) even if everyone else already passed", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    // order is [1,2,3,0]; nobody has bid yet when it reaches the last active seat.
    engine.placeBid(1, "pass");
    engine.placeBid(2, "pass");
    engine.placeBid(3, "pass");
    expect(engine.nextToBid).toBe(0); // the lone remaining seat still gets to act
    engine.placeBid(0, 10);

    const snap = engine.snapshot();
    expect(snap.phase).toBe("naming_trump"); // bidding, then immediately alone -> ends
    expect(snap.bidderSeat).toBe(0);
    expect(snap.contract).toBe(10);
  });
});

describe("Tarneeb61Engine - naming trump", () => {
  function auctionWon(): Tarneeb61Engine {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, "pass");
    engine.placeBid(2, 8);
    engine.placeBid(3, "pass");
    engine.placeBid(0, "pass");
    return engine;
  }

  it("only the auction's winner may name trump, which starts play with them leading", () => {
    const engine = auctionWon();
    expect(() => engine.nameTrump(0, "hearts")).toThrow("not_your_turn");

    engine.nameTrump(2, "hearts");
    const snap = engine.snapshot();
    expect(snap.phase).toBe("playing");
    expect(snap.trump).toBe("hearts");
    expect(snap.turnToPlay).toBe(2); // winning bidder leads the first trick (RULES.md)
  });

  it("refuses nameTrump outside of the naming_trump phase", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => engine.nameTrump(1, "spades")).toThrow("not_naming_trump_phase");
  });
});

describe("Tarneeb61Engine - trick play", () => {
  it("enforces the follow-suit rule and lets a void seat trump freely", () => {
    // seat1=hearts, seat2=spades, seat3=diamonds, seat0(dealer)=clubs.
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => stackedDeck(0, hands) });
    engine.placeBid(1, "pass");
    engine.placeBid(2, 8);
    engine.placeBid(3, "pass");
    engine.placeBid(0, "pass");
    engine.nameTrump(2, "spades");

    expect(engine.turnToPlay).toBe(2);
    engine.playCard(2, "spades-2"); // leader
    expect(() => engine.playCard(3, "clubs-14")).toThrow("card_not_in_hand"); // seat3 holds diamonds only, not clubs

    engine.playCard(3, "diamonds-14"); // void in spades, plays their only suit freely
    engine.playCard(0, "clubs-14");
    engine.playCard(1, "hearts-14");

    const justCompleted = engine.snapshot();
    expect(justCompleted.tricksWonBySeat[2]).toBe(1); // even a low trump beats everything else
    expect(justCompleted.turnToPlay).toBeNull();

    engine.advanceAfterTrick();
    expect(engine.snapshot().turnToPlay).toBe(2); // trick winner leads next
  });

  it("plays a full deal, scores it per team (not per seat), and reaches match_over", () => {
    // seat1+seat3 = team 1 (hearts/diamonds, no trump); seat0+seat2 = team 0, seat2 holds trump and sweeps all 13.
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new Tarneeb61Engine({
      dealer: 0,
      deckProvider: () => stackedDeck(0, hands),
      scores: { 0: 50, 1: 20 }, // seat2's team (0) is 11 short of 61
    });
    engine.placeBid(1, "pass");
    engine.placeBid(2, 8); // contract 8, team 0 will sweep all 13 - an unbid-for Kaboot
    engine.placeBid(3, "pass");
    engine.placeBid(0, "pass");
    engine.nameTrump(2, "spades");

    playOutHand(engine);
    const snap = engine.snapshot();

    expect(snap.tricksWonBySeat).toEqual({ 0: 0, 1: 0, 2: 13, 3: 0 });
    expect(snap.lastDealResult).toEqual({ team0Points: 16, team1Points: 0 }); // unbid sweep bonus, not raw 13
    expect(snap.scores).toEqual({ 0: 66, 1: 20 });
    expect(snap.phase).toBe("match_over");
    expect(snap.matchWinner).toBe(0);
  });

  it("scores a failed contract against the bidding team and moves to hand_over, then rotates the dealer", () => {
    // seat1 bids high (9) but their team (1, with seat3) holds no trump and loses every trick to team 0.
    const hands = oneSuitPerSeat({ 0: "spades", 1: "hearts", 2: "clubs", 3: "diamonds" });
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => stackedDeck(0, hands) });
    engine.placeBid(1, 9);
    engine.placeBid(2, "pass");
    engine.placeBid(3, "pass");
    engine.placeBid(0, "pass");
    engine.nameTrump(1, "spades"); // names a suit their team doesn't hold - seat0 (team 0) sweeps instead

    playOutHand(engine);
    const snap = engine.snapshot();

    expect(snap.tricksWonBySeat[0]).toBe(13);
    // team1 (bidder, seat1+seat3) failed contract 9: loses 9; team0 (defense) scores its own 13 tricks.
    expect(snap.lastDealResult).toEqual({ team0Points: 13, team1Points: -9 });
    expect(snap.scores).toEqual({ 0: 13, 1: -9 });
    expect(snap.phase).toBe("hand_over");

    engine.startNextHand();
    const next = engine.snapshot();
    expect(next.phase).toBe("bidding");
    expect(next.dealer).toBe(1); // rotated from 0
    expect(next.tricksWonBySeat).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 });
  });

  it("refuses startNextHand outside of hand_over, and advanceAfterTrick before a trick is complete", () => {
    const engine = new Tarneeb61Engine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => engine.startNextHand()).toThrow("hand_not_over");
    expect(() => engine.advanceAfterTrick()).toThrow("trick_not_complete");
  });
});
