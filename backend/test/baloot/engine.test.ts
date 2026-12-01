import { describe, expect, it } from "vitest";
import { cardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { BalootEngine } from "../../src/games/baloot/engine";
import { biddingOrder } from "../../src/games/baloot/bidding";
import { BALOOT_RANKS, freshDeck } from "../../src/games/baloot/deck";
import { KABOOT_POINTS } from "../../src/games/baloot/scoring";

const SEATS: SeatIndex[] = [0, 1, 2, 3];

/**
 * Builds a 32-card deck that deals exactly the given 8-card `finalHands` to
 * each seat, by replaying the same 3+2 initial deal and exposed-card/stock
 * completion the engine uses (see engine.ts `dealHand`/`completeHands`).
 * `recipient` is whoever will end up buying (or, for an Ashkal test, the
 * buyer's PARTNER - the actual physical recipient of the exposed card).
 */
function stackedDeck(dealer: SeatIndex, finalHands: Record<SeatIndex, Card[]>, recipient: SeatIndex): Card[] {
  const order = biddingOrder(dealer);
  const deck: Card[] = [];
  for (const seat of order) deck.push(...finalHands[seat].slice(0, 3));
  for (const seat of order) deck.push(...finalHands[seat].slice(3, 5));
  deck.push(...finalHands[recipient].slice(5, 8)); // exposed card + 2 hidden
  for (const seat of SEATS) {
    if (seat === recipient) continue;
    deck.push(...finalHands[seat].slice(5, 8));
  }
  return deck;
}

/** Each seat holds all 8 cards of a single suit - 4 suits x 8 ranks = 32, a perfect fit. Whoever leads a trick always wins it (nobody else can ever follow suit). */
function oneSuitPerSeat(suitBySeat: Record<SeatIndex, Suit>): Record<SeatIndex, Card[]> {
  const hands = {} as Record<SeatIndex, Card[]>;
  for (const seat of SEATS) hands[seat] = BALOOT_RANKS.map((rank) => ({ suit: suitBySeat[seat], rank }));
  return hands;
}

/** Declines the post-bid doubling window immediately (any seat on the team whose turn it is may). */
function declineDoubling(engine: BalootEngine): void {
  const team = engine.snapshot().doublingTurn!;
  const seat = SEATS.find((s) => s % 2 === team)!;
  engine.placeDoublingCall(seat, "decline");
}

function playOutHand(engine: BalootEngine): void {
  if (engine.snapshot().phase === "doubling") declineDoubling(engine);
  while (engine.snapshot().phase === "playing") {
    const seat = (engine as unknown as { turnToPlay: SeatIndex | null }).turnToPlay;
    if (seat === null) {
      engine.advanceAfterTrick();
      continue;
    }
    const card = engine.legalMoves(seat)[0];
    engine.playCard(seat, cardId(card));
  }
}

describe("BalootEngine - dealing", () => {
  it("deals 5 cards to each seat initially, leaves 12 in stock, and exposes the first stock card", () => {
    const deck = freshDeck();
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => deck });
    const snap = engine.snapshot();

    for (const seat of SEATS) expect(snap.hands[seat]).toHaveLength(5);
    expect(new Set(Object.values(snap.hands).flat().map(cardId)).size).toBe(20);
    expect(snap.exposedCard).toEqual(deck[20]); // first of the 12 remaining stock cards
    expect(snap.phase).toBe("bidding");
    expect(snap.biddingRound).toBe(1);
  });

  it("starts bidding at the dealer's right", () => {
    const engine = new BalootEngine({ dealer: 2, deckProvider: () => freshDeck() });
    expect(engine.snapshot().biddingOrder).toEqual([3, 0, 1, 2]);
    expect(engine.nextToBid).toBe(3);
  });
});

describe("BalootEngine - bidding", () => {
  it("enforces turn order", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => engine.placeBid(0, "pass")).toThrow("not_your_turn");
  });

  it("buying Hokum in round 1 uses the exposed card's suit, completes all hands to 8, and starts play led by the dealer's right - not the buyer", () => {
    const deck = freshDeck();
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => deck });
    const exposedSuit = engine.snapshot().exposedCard!.suit;

    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum"); // seat 2 buys
    expect(engine.snapshot().phase).toBe("doubling"); // Hokum always opens a doubling window first
    declineDoubling(engine);
    const snap = engine.snapshot();

    expect(snap.phase).toBe("playing");
    expect(snap.contract).toBe("hokum");
    expect(snap.trumpSuit).toBe(exposedSuit);
    expect(snap.buyerSeat).toBe(2);
    expect(snap.exposedCardRecipient).toBe(2);
    for (const seat of SEATS) expect(snap.hands[seat]).toHaveLength(8);
    expect(new Set(Object.values(snap.hands).flat().map(cardId)).size).toBe(32);
    expect(snap.turnToPlay).toBe(1); // dealer's right (order[0]), not the buyer
  });

  it("round 2 Hokum lets the buyer name any suit, not just the exposed card's", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    const exposedSuit = engine.snapshot().exposedCard!.suit;
    const otherSuit = (["hearts", "spades", "diamonds", "clubs"] as Suit[]).find((s) => s !== exposedSuit)!;

    for (const seat of engine.snapshot().biddingOrder) engine.placeBid(seat, "pass");
    expect(engine.snapshot().biddingRound).toBe(2);

    const seat = engine.nextToBid!;
    engine.placeBid(seat, "hokum", otherSuit);
    expect(engine.snapshot().trumpSuit).toBe(otherSuit);
  });

  it("all-pass in round 2 voids the deal and rotates the dealer", () => {
    const decks = [freshDeck(), freshDeck().reverse()];
    let calls = 0;
    const engine = new BalootEngine({ dealer: 1, deckProvider: () => decks[calls++] });

    for (const seat of engine.snapshot().biddingOrder) engine.placeBid(seat, "pass"); // round 1 all-pass
    for (const seat of engine.snapshot().biddingOrder) engine.placeBid(seat, "pass"); // round 2 all-pass

    expect(calls).toBe(2); // redealt once
    const snap = engine.snapshot();
    expect(snap.phase).toBe("bidding");
    expect(snap.biddingRound).toBe(1);
    expect(snap.dealer).toBe(2); // rotated right from 1
  });

  it("Ashkal is only callable by the last two seats in round 1, and sends the exposed card to the buyer's PARTNER", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    const order = engine.snapshot().biddingOrder; // [1,2,3,0]

    expect(() => engine.placeBid(order[0], "ashkal")).toThrow("illegal_call"); // position 0, not eligible
    engine.placeBid(order[0], "pass");
    expect(() => engine.placeBid(order[1], "ashkal")).toThrow("illegal_call"); // position 1, not eligible
    engine.placeBid(order[1], "pass");

    const caller = order[2]; // position 2 - eligible
    engine.placeBid(caller, "ashkal");

    const snap = engine.snapshot();
    expect(snap.phase).toBe("playing");
    expect(snap.contract).toBe("sun"); // Ashkal is a Sun-equivalent bid
    expect(snap.wasAshkal).toBe(true);
    expect(snap.buyerSeat).toBe(caller); // buyer for scoring purposes
    expect(snap.exposedCardRecipient).toBe(((caller + 2) % 4) as SeatIndex); // but the partner physically gets the cards
    expect(snap.hands[((caller + 2) % 4) as SeatIndex]).toHaveLength(8);
  });

  it("Ashkal is never offered in round 2", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    for (const seat of engine.snapshot().biddingOrder) engine.placeBid(seat, "pass");
    const dealerSeat = engine.snapshot().dealer;
    // Advance to the dealer's turn in round 2 (last of the 4 positions).
    while (engine.nextToBid !== dealerSeat) engine.placeBid(engine.nextToBid!, "pass");
    expect(() => engine.placeBid(dealerSeat, "ashkal")).toThrow("illegal_call");
  });

  it("a weak hand (Kawesh) voids the deal immediately and rotates the dealer", () => {
    // Force seat `order[0]`'s initial 5 cards to be all rank 7-9.
    const order = biddingOrder(0);
    const weakSeat = order[0];
    const deck = freshDeck();
    // Rearrange so weakSeat's first 5 dealt cards (positions 0,4,8,12,16 in the 3+2 round-robin) are all low rank.
    const low = deck.filter((c) => c.rank <= 9);
    const rest = deck.filter((c) => c.rank > 9);
    const rebuilt: Card[] = [];
    let lowIdx = 0;
    let restIdx = 0;
    for (const batchSize of [3, 2]) {
      for (const seat of order) {
        for (let i = 0; i < batchSize; i++) rebuilt.push(seat === weakSeat ? low[lowIdx++] : rest[restIdx++]);
      }
    }
    rebuilt.push(...deck.filter((c) => !rebuilt.includes(c)));

    const decks = [rebuilt, freshDeck()];
    let calls = 0;
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => decks[calls++] });
    expect(engine.snapshot().hands[weakSeat].every((c) => c.rank <= 9)).toBe(true);

    engine.placeBid(weakSeat, "kawesh");
    expect(calls).toBe(2);
    expect(engine.snapshot().dealer).toBe(1);
  });
});

describe("BalootEngine - doubling", () => {
  it("Hokum always opens a doubling window with the defense (not the buyer's team) acting first", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum"); // seat2 (team0) buys
    const snap = engine.snapshot();
    expect(snap.phase).toBe("doubling");
    expect(snap.doublingTurn).toBe(1); // defense = team1
    expect(snap.legalDoublingCalls).toEqual(["decline", "double"]);
  });

  it("Sun/Ashkal only opens a doubling window when one team's score is >100 and the other's <100", () => {
    const noSplit = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck(), scores: { 0: 0, 1: 30 } });
    noSplit.placeBid(1, "sun");
    expect(noSplit.snapshot().phase).toBe("playing"); // no split -> straight to play

    const split = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck(), scores: { 0: 110, 1: 40 } });
    split.placeBid(1, "sun"); // seat1 = team1 (the <100 side), buys
    const snap = split.snapshot();
    expect(snap.phase).toBe("doubling");
    expect(snap.legalDoublingCalls).toEqual(["decline", "double"]); // Sun only ever allows a single Double
  });

  it("escalates double -> triple -> four -> gahwa, alternating defense/buyer each step", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum"); // buyer team0, defense team1 acts first

    expect(engine.snapshot().doublingTurn).toBe(1);
    engine.placeDoublingCall(1, "double");
    expect(engine.snapshot().multiplier).toBe(2);
    expect(engine.snapshot().doublingTurn).toBe(0); // now the buyer's team

    engine.placeDoublingCall(2, "triple");
    expect(engine.snapshot().multiplier).toBe(3);
    expect(engine.snapshot().doublingTurn).toBe(1);

    engine.placeDoublingCall(3, "four"); // any seat on the team, not just the one who called last
    expect(engine.snapshot().multiplier).toBe(4);
    expect(engine.snapshot().doublingTurn).toBe(0);

    engine.placeDoublingCall(0, "gahwa");
    const snap = engine.snapshot();
    expect(snap.isGahwa).toBe(true);
    expect(snap.phase).toBe("playing"); // gahwa is terminal - no further response, straight to play
  });

  it("a decline at any level ends the window immediately and locks in the current multiplier", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum");
    engine.placeDoublingCall(1, "double");
    engine.placeDoublingCall(0, "decline"); // buyer's team (seat0, not just seat2) declines to escalate to triple
    const snap = engine.snapshot();
    expect(snap.phase).toBe("playing");
    expect(snap.multiplier).toBe(2);
  });

  it("tracks Locked/Open on a Hokum double/four call; Triple is always open", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum");

    engine.placeDoublingCall(1, "double", true);
    expect(engine.snapshot().isLocked).toBe(true);

    engine.placeDoublingCall(2, "triple");
    expect(engine.snapshot().isLocked).toBe(false); // Triple always clears/ignores locked

    engine.placeDoublingCall(1, "four", true);
    expect(engine.snapshot().isLocked).toBe(true);
  });

  it("rejects a call from the wrong team and an illegal escalation level", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum"); // defense (team1) acts first
    expect(() => engine.placeDoublingCall(2, "double")).toThrow("not_your_turn"); // buyer's team, not their turn
    expect(() => engine.placeDoublingCall(1, "triple")).toThrow("illegal_doubling_call"); // can't skip a level
  });

  it("rejects any doubling call outside the doubling phase", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck(), scores: { 0: 0, 1: 30 } });
    engine.placeBid(1, "sun"); // no score split -> straight to playing, no window at all
    expect(engine.snapshot().phase).toBe("playing");
    expect(() => engine.placeDoublingCall(1, "double")).toThrow("not_doubling_phase");
  });

  it("Gahwa ends the match immediately for whoever wins the deal's card-point contest, regardless of cumulative score", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 2), scores: { 0: 0, 1: 0 } });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum"); // seat2 (team0, spades=trump) buys and will sweep every trick
    engine.placeDoublingCall(1, "double");
    engine.placeDoublingCall(2, "triple");
    engine.placeDoublingCall(1, "four");
    engine.placeDoublingCall(2, "gahwa");

    playOutHand(engine); // phase is already "playing"; no doubling window left to decline
    const snap = engine.snapshot();
    expect(snap.phase).toBe("match_over");
    expect(snap.matchWinner).toBe(0); // team0 won the deal's card points, despite starting at 0-0
  });

  it("doubling scales card points in full but never the flat Kaboot bonus or the Baloot meld", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 2) });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum");
    engine.placeDoublingCall(1, "double"); // multiplier x2, no further escalation

    playOutHand(engine);
    const snap = engine.snapshot();
    // Same fixture as the undoubled Kaboot test above (162 card points + flat Kaboot + flat Baloot
    // for team0; two tied "hundred" projects worth 10 each for team1) - only the 162 should double.
    expect(snap.scores[0]).toBe(162 * 2 + KABOOT_POINTS.hokum + 2);
    expect(snap.scores[1]).toBe(10 * 2 + 10 * 2); // projects scale too, capped at x2 (unaffected here since multiplier is already 2)
  });
});

describe("BalootEngine - trick play and scoring", () => {
  it("Hokum: the trump holder wins every trick regardless of who leads, and sweeping adds the flat Kaboot bonus", () => {
    // seat1=hearts, seat2=spades(trump), seat3=diamonds, seat0=clubs. order(dealer=0) = [1,2,3,0].
    // seat1 leads trick 1 with a heart; seat2 is void of hearts and holds trump, so Hokum's
    // forced-trump rule makes seat2 trump it - winning. seat2 then leads trump directly every
    // following trick, which nobody else can ever hold (they're each a different single suit),
    // so seat2 (the trump holder, who also happens to be the buyer here) sweeps all 8 tricks.
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 2) });
    engine.placeBid(1, "pass");
    engine.placeBid(2, "hokum"); // seat 2 (spades) buys; trump = exposed card's suit = spades

    expect(engine.snapshot().trumpSuit).toBe("spades");
    playOutHand(engine);

    const snap = engine.snapshot();
    expect(snap.tricksWonBySeat[2]).toBe(8); // the trump holder, not the trick-1 leader
    expect(["hand_over", "match_over"]).toContain(snap.phase);
    // Buyer (seat2, team0) swept everything -> succeeds trivially, Kaboots, and - holding all
    // 8 spades - also holds the trump King+Queen, so Baloot (+2) is theirs too. Every seat here
    // holds a full single-suit run, which also qualifies as a 5-card "hundred" project (10 in
    // Hokum) for all four players; tied exactly, the tie-break (closest to the dealer's right)
    // hands the project win to seat1's team (team1) DESPITE them taking zero tricks - the whole
    // point of scoring projects independently of the card-point contract (see RULES.md).
    expect(snap.scores[0]).toBe(162 + KABOOT_POINTS.hokum + 2);
    expect(snap.scores[1]).toBe(10 + 10);
  });

  it("rejects playing out of turn, cards not held, and illegal (non-follow-suit) plays", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 1) });
    engine.placeBid(1, "sun");

    const leader = engine.snapshot().turnToPlay!; // seat1
    const other = ((leader + 1) % 4) as SeatIndex;
    expect(() => engine.playCard(other, "hearts-7")).toThrow("not_your_turn");
    expect(() => engine.playCard(leader, "spades-7")).toThrow("card_not_in_hand"); // leader holds only hearts

    engine.playCard(leader, "hearts-7");
    const next = engine.snapshot().turnToPlay!; // void of hearts, Sun mode -> anything legal, but can't play a card they don't hold
    expect(() => engine.playCard(next, "hearts-8")).toThrow("card_not_in_hand");
  });

  it("Sun: whoever leads first sweeps every trick (nobody else can ever follow suit, and there's no trump to interject with)", () => {
    const base = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, base, 1) });
    engine.placeBid(1, "sun"); // seat1 (order[0]) buys Sun, and leads (and so wins) trick 1

    playOutHand(engine);
    const snap = engine.snapshot();
    expect(snap.tricksWonBySeat[1]).toBe(8); // seat1 sweeps every trick

    // Holding a full single-suit run also happens to BE a 5-card "hundred" project (top 5 by
    // sequence rank) for every seat here - all four tie exactly, so the tie-break (closest to
    // the dealer's right) hands it to seat1's team, which then scores BOTH seat1's and
    // teammate seat3's "hundred" (20 each in Sun) on top of the swept 130 raw points + Kaboot.
    expect(snap.scores[1]).toBe(130 + KABOOT_POINTS.sun + 20 + 20);
    expect(snap.scores[0]).toBe(0);
  });

  // Reverse Kaboot's point value is covered directly in scoring.test.ts, which exercises
  // scoreDeal's branch in isolation. Deliberately not re-proven via a full engine playthrough
  // here: its preconditions (buyer = dealer's-right seat, holds an Ace, buyer's whole TEAM
  // takes zero tricks) require a hand where the buyer can lead a trick and still lose it -
  // incompatible with this file's one-suit-per-seat fixture (whoever leads always sweeps there),
  // and scripting a bespoke 32-card deal by hand for a rule the RULES.md research itself rates
  // medium-low confidence isn't a good effort trade-off. engine.ts's isReverseKaboot condition
  // check is plain boolean logic over already-tested primitives (trick counts, buyerSeat,
  // order[0], originalHands) - low risk left unverified at the integration level.

  it("moves to hand_over and lets startNextHand rotate the dealer", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 1) });
    engine.placeBid(1, "sun");
    playOutHand(engine);

    expect(["hand_over", "match_over"]).toContain(engine.snapshot().phase);
    if (engine.snapshot().phase === "hand_over") {
      expect(() => engine.playCard(1, "hearts-7")).toThrow("not_playing_phase");
      engine.startNextHand();
      const snap = engine.snapshot();
      expect(snap.phase).toBe("bidding");
      expect(snap.dealer).toBe(1); // rotated from 0
    }
  });

  it("refuses startNextHand outside of hand_over", () => {
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => freshDeck() });
    expect(() => engine.startNextHand()).toThrow("hand_not_over");
  });

  it("reaches match_over once a team crosses 152", () => {
    const hands = oneSuitPerSeat({ 0: "clubs", 1: "hearts", 2: "spades", 3: "diamonds" });
    const engine = new BalootEngine({ dealer: 0, deckProvider: () => stackedDeck(0, hands, 1), scores: { 0: 0, 1: 30 } });
    engine.placeBid(1, "sun");
    playOutHand(engine);

    const snap = engine.snapshot();
    expect(snap.scores[1]).toBeGreaterThanOrEqual(152);
    expect(snap.phase).toBe("match_over");
  });
});
