import { describe, expect, it } from "vitest";
import { RANKS, cardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { TrixEngine } from "../../src/games/trix/engine";
import { freshDeck } from "../../src/games/trix/deck";
import type { TrixGameType } from "../../src/games/trix/types";

const SEATS: SeatIndex[] = [0, 1, 2, 3];

/** Round-robin deal starting at seat 0 (Trix has no dealer/trump concept). */
function stackedDeck(handsBySeat: Record<SeatIndex, Card[]>): Card[] {
  const deck: Card[] = [];
  for (let k = 0; k < 13; k++) {
    for (const seat of SEATS) deck.push(handsBySeat[seat][k]);
  }
  return deck;
}

/** One player holds an entire suit; makes tricks (and Trex finish order) fully predictable. */
function oneSuitPerSeat(suitBySeat: Record<SeatIndex, Suit>): Record<SeatIndex, Card[]> {
  const hands = {} as Record<SeatIndex, Card[]>;
  for (const seat of SEATS) hands[seat] = RANKS.map((rank) => ({ suit: suitBySeat[seat], rank }));
  return hands;
}

/** Deck for one hand: `soloSeat` holds all of `soloSuit`; the other 3 seats get one of `others` each, in seat order. */
function fullSuitDeck(soloSeat: SeatIndex, soloSuit: Suit, others: readonly Suit[]): Card[] {
  const suitBySeat = { [soloSeat]: soloSuit } as Record<SeatIndex, Suit>;
  SEATS.filter((s) => s !== soloSeat).forEach((s, i) => (suitBySeat[s] = others[i]));
  return stackedDeck(oneSuitPerSeat(suitBySeat));
}

/** Plays a trick-based (non-Trex) hand to completion, advancing past every trick. */
function playOutTrickHand(engine: TrixEngine): void {
  while (engine.snapshot().phase === "playing") {
    const seat = engine.turnToPlay;
    if (seat === null) {
      engine.advanceAfterTrick();
      continue;
    }
    engine.playCard(seat, cardId(engine.legalMoves(seat)[0]));
  }
}

/** Plays a Trex hand to completion, passing whenever a seat has no legal move. */
function playOutTrexHand(engine: TrixEngine): void {
  while (engine.snapshot().phase === "playing") {
    const seat = engine.turnToPlay!;
    const moves = engine.legalMoves(seat);
    if (moves.length === 0) engine.pass(seat);
    else engine.playCard(seat, cardId(moves[0]));
  }
}

describe("TrixEngine - dealing and chooser", () => {
  it("deals 13 cards to each seat and picks the 7-of-hearts holder as the first chooser", () => {
    const deck = freshDeck(); // unshuffled: hearts 2..14 first (index 0-12), so hearts-7 is at index 5
    const engine = new TrixEngine({ deckProvider: () => deck });
    const snap = engine.snapshot();

    for (const seat of SEATS) expect(snap.hands[seat]).toHaveLength(13);
    expect(snap.currentChooser).toBe((5 % 4) as SeatIndex); // seat 1
    expect(snap.phase).toBe("choosing");
    expect(snap.remainingGames).toHaveLength(5);
    expect(snap.blocksCompleted).toBe(0);
    expect(snap.partnership).toBe(true); // default
    expect(snap.scores).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 });
  });
});

describe("TrixEngine - choosing a game", () => {
  it("only the current chooser may pick, and only a not-yet-used game", () => {
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    expect(engine.snapshot().currentChooser).toBe(0);

    expect(() => engine.chooseGame(1, "lawtoosh")).toThrow("not_your_turn");
    engine.chooseGame(0, "lawtoosh");
    expect(engine.snapshot().phase).toBe("playing");
    expect(engine.snapshot().currentGame).toBe("lawtoosh");
    expect(engine.turnToPlay).toBe(0); // chooser leads first
  });

  it("rejects picking a game already used by this chooser", () => {
    const decks = [
      fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]),
      fullSuitDeck(0, "spades", ["hearts", "diamonds", "clubs"]),
    ];
    let call = 0;
    const engine = new TrixEngine({ deckProvider: () => decks[call++] });

    engine.chooseGame(0, "lawtoosh");
    playOutTrickHand(engine);
    expect(engine.snapshot().phase).toBe("hand_over");

    engine.continueToNextHand();
    expect(engine.snapshot().currentChooser).toBe(0); // still seat 0's block (only 1 of 5 used)
    expect(() => engine.chooseGame(0, "lawtoosh")).toThrow("game_already_used");
  });

  it("rejects choosing outside of the choosing phase", () => {
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    engine.chooseGame(0, "lawtoosh");
    expect(() => engine.chooseGame(0, "diamonds")).toThrow("not_choosing_phase");
  });
});

describe("TrixEngine - avoidance games", () => {
  // Chooser (seat 0) always holds the 7 of hearts - and the whole hearts
  // suit - so they're auto-picked as chooser and win every trick (only they
  // ever hold the led suit). Seats 1/2/3 hold spades/diamonds/clubs whole.
  function bidded(game: TrixGameType) {
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    engine.chooseGame(0, game);
    return engine;
  }

  it("لطوش: the leader (holding the whole led suit) wins every trick, -15 each - plays all 13", () => {
    const engine = bidded("lawtoosh");
    playOutTrickHand(engine);
    const snap = engine.snapshot();
    expect(snap.phase).toBe("hand_over");
    expect(snap.scores[0]).toBe(-15 * 13); // seat 0 -> team 0
    expect(snap.scores[1]).toBe(0);
    expect(snap.hands[0]).toEqual([]); // no early end: all 13 tricks played
  });

  it("دينار: one diamond per trick captured (seat 2 holds the whole suit), -10 each - plays all 13", () => {
    const engine = bidded("diamonds");
    playOutTrickHand(engine);
    const snap = engine.snapshot();
    expect(snap.scores[0]).toBe(-10 * 13);
    expect(snap.hands[0]).toEqual([]);
  });

  it("بنات: ends the instant all 4 queens are captured, leaving cards unplayed", () => {
    const engine = bidded("queens");
    playOutTrickHand(engine);
    const snap = engine.snapshot();
    // Trick #11 (rank 12 for everyone, since each seat holds one whole suit
    // and always plays its lowest remaining card) contains all four queens -
    // the hand ends right there, 2 tricks (K, A of each suit) short of 13.
    expect(snap.scores[0]).toBe(-25 * 4);
    expect(snap.phase).toBe("hand_over");
    expect(snap.hands[0]).toHaveLength(2);
  });

  it("ختيار الكبا: ends the instant the king of hearts is captured, leaving cards unplayed", () => {
    const engine = bidded("kingOfHearts");
    playOutTrickHand(engine);
    const snap = engine.snapshot();
    // Every suit's king lands in the same trick too, but the penalty only checks hearts specifically.
    expect(snap.scores[0]).toBe(-75);
    expect(snap.phase).toBe("hand_over");
    expect(snap.hands[0]).toHaveLength(1); // only the ace of each suit is left unplayed
  });

  it("enforces follow-suit and turn order same as any trick game", () => {
    const engine = bidded("lawtoosh");
    const leader = engine.turnToPlay!;
    expect(() => engine.playCard(((leader + 1) % 4) as SeatIndex, "hearts-2")).toThrow("not_your_turn");
    engine.playCard(leader, cardId(engine.legalMoves(leader)[0]));

    const next = engine.turnToPlay!;
    const offSuit = engine.snapshot().hands[next][0]; // next seat holds an entirely different suit
    expect(() => engine.playCard(next, cardId(offSuit))).not.toThrow(); // void in hearts: any card is legal
  });

  it("holds the completed trick (turnToPlay null) until advanceAfterTrick", () => {
    const engine = bidded("lawtoosh");
    for (let i = 0; i < 4; i++) {
      const seat = engine.turnToPlay!;
      engine.playCard(seat, cardId(engine.legalMoves(seat)[0]));
    }
    expect(engine.turnToPlay).toBeNull();
    expect(engine.snapshot().currentTrick).toHaveLength(4);
    expect(() => engine.advanceAfterTrick()).not.toThrow();
    expect(engine.snapshot().currentTrick).toEqual([]);
  });
});

describe("TrixEngine - Trex", () => {
  it("with one suit per seat, no one ever passes and finish order matches turn order", () => {
    // seat0 (chooser) leads with its own suit's Jack; each other seat, on its
    // very first turn, can only legally open its own suit's Jack too - after
    // that every seat always has a legal extension of its own suit until
    // empty, so turn order alone determines finish order: 0, 1, 2, 3.
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    engine.chooseGame(0, "trex");
    playOutTrexHand(engine);

    const snap = engine.snapshot();
    expect(snap.phase).toBe("hand_over");
    expect(snap.trexFinishOrder).toEqual([0, 1, 2, 3]);
    // seat0 finishes 1st (+200), seat1 2nd (+150), seat2 3rd (+100), seat3 4th (+50).
    expect(snap.scores).toEqual({ 0: 200, 1: 150, 2: 100, 3: 50 });
    expect(Object.values(snap.hands).every((h) => h.length === 0)).toBe(true);
  });

  it("only a Jack (of an unopened suit) is legal as the very first move", () => {
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    engine.chooseGame(0, "trex");
    expect(engine.legalMoves(0).map(cardId)).toEqual(["hearts-11"]);
    expect(() => engine.playCard(0, "hearts-12")).toThrow("illegal_trex_move");
  });

  it("rejects passing when a legal move exists, and passing out of turn", () => {
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    engine.chooseGame(0, "trex");
    expect(() => engine.pass(1)).toThrow("not_your_turn");

    engine.playCard(0, "hearts-11"); // opens hearts
    // seat 1 (all spades) can legally open its own Jack - must play, not pass.
    expect(() => engine.pass(1)).toThrow("legal_move_available");
  });
});

describe("TrixEngine - solo mode (no partnership)", () => {
  it("scores each seat independently, not pooled into a team", () => {
    const engine = new TrixEngine({
      deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]),
      partnership: false,
      scores: { 0: 100, 1: 50, 2: 0, 3: 0 },
    });
    expect(engine.snapshot().partnership).toBe(false);
    engine.chooseGame(0, "lawtoosh");
    playOutTrickHand(engine);
    // Only seat 0 (the sole loser of every trick) changes - each seat's own score, not a team pool.
    expect(engine.snapshot().scores).toEqual({ 0: 100 - 15 * 13, 1: 50, 2: 0, 3: 0 });
  });

  /** Plays a full 20-hand match with the same deterministic chooser-holds-a-whole-suit setup as the partnership test. */
  function playFullMatch(engine: TrixEngine) {
    const games: TrixGameType[] = ["lawtoosh", "diamonds", "queens", "kingOfHearts", "trex"];
    const suitCycle: Suit[] = ["hearts", "spades", "diamonds", "clubs"];
    for (let block = 0; block < 4; block++) {
      const chooser = block as SeatIndex;
      for (const game of games) {
        engine.chooseGame(chooser, game);
        if (game === "trex") playOutTrexHand(engine);
        else playOutTrickHand(engine);
        if (engine.snapshot().phase === "hand_over") engine.continueToNextHand();
      }
    }
  }

  it("a fully symmetric match (each seat is chooser once, identically) ties - no single winner", () => {
    const suitCycle: Suit[] = ["hearts", "spades", "diamonds", "clubs"];
    let deck: Card[] = fullSuitDeck(0, suitCycle[0], suitCycle.slice(1));
    const engine = new TrixEngine({ partnership: false, deckProvider: () => deck });
    // Re-deal before each chooseGame so the current chooser always holds a whole suit.
    const originalChoose = engine.chooseGame.bind(engine);
    engine.chooseGame = (seat, game) => {
      deck = fullSuitDeck(seat, suitCycle[seat], suitCycle.filter((s) => s !== suitCycle[seat]));
      originalChoose(seat, game);
    };

    playFullMatch(engine);

    const snap = engine.snapshot();
    expect(snap.phase).toBe("match_over");
    expect(snap.scores).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 }); // symmetric: every seat nets to zero
    expect(snap.winner).toBeNull();
  });

  it("a seeded head start survives the same symmetric match and wins outright", () => {
    const suitCycle: Suit[] = ["hearts", "spades", "diamonds", "clubs"];
    let deck: Card[] = fullSuitDeck(0, suitCycle[0], suitCycle.slice(1));
    const engine = new TrixEngine({
      partnership: false,
      scores: { 0: 1000, 1: 0, 2: 0, 3: 0 },
      deckProvider: () => deck,
    });
    const originalChoose = engine.chooseGame.bind(engine);
    engine.chooseGame = (seat, game) => {
      deck = fullSuitDeck(seat, suitCycle[seat], suitCycle.filter((s) => s !== suitCycle[seat]));
      originalChoose(seat, game);
    };

    playFullMatch(engine);

    const snap = engine.snapshot();
    expect(snap.phase).toBe("match_over");
    expect(snap.scores[0]).toBe(1000); // the symmetric part still nets to zero for every seat
    expect(snap.winner).toEqual([0]);
  });
});

describe("TrixEngine - continueToNextHand and match completion", () => {
  it("refuses to continue before the hand is over", () => {
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    expect(() => engine.continueToNextHand()).toThrow("hand_not_over");
  });

  it("rotates the chooser only after all 5 of their games are used", () => {
    const games: TrixGameType[] = ["lawtoosh", "diamonds", "queens", "kingOfHearts", "trex"];
    let calls = 0;
    const decks = [
      fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]), // hand 1 (also picks seat 0 as chooser)
      fullSuitDeck(0, "spades", ["hearts", "diamonds", "clubs"]), // hand 2
      fullSuitDeck(0, "diamonds", ["hearts", "spades", "clubs"]), // hand 3
      fullSuitDeck(0, "clubs", ["hearts", "spades", "diamonds"]), // hand 4
      fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]), // hand 5 (trex)
      fullSuitDeck(1, "hearts", ["spades", "diamonds", "clubs"]), // dealt after rotating to the next chooser
    ];
    const engine = new TrixEngine({ deckProvider: () => decks[calls++] });

    for (const game of games) {
      expect(engine.snapshot().currentChooser).toBe(0);
      engine.chooseGame(0, game);
      if (game === "trex") playOutTrexHand(engine);
      else playOutTrickHand(engine);
      expect(engine.snapshot().phase).toBe("hand_over");
      engine.continueToNextHand();
    }

    expect(engine.snapshot().currentChooser).toBe(1); // rotated after seat 0's 5th game
    expect(engine.snapshot().blocksCompleted).toBe(1);
  });

  it("plays a full 20-hand match (partnership) and declares whichever team scored higher", () => {
    const games: TrixGameType[] = ["lawtoosh", "diamonds", "queens", "kingOfHearts", "trex"];
    const suitCycle: Suit[] = ["hearts", "spades", "diamonds", "clubs"];
    let deck: Card[] = fullSuitDeck(0, suitCycle[0], suitCycle.slice(1));
    const engine = new TrixEngine({ deckProvider: () => deck });

    for (let block = 0; block < 4; block++) {
      const chooser = block as SeatIndex;
      for (const game of games) {
        expect(engine.snapshot().currentChooser).toBe(chooser);
        // Re-deal so the current chooser holds a full suit for this hand (deterministic tricks/finish order).
        deck = fullSuitDeck(chooser, suitCycle[chooser], suitCycle.filter((s) => s !== suitCycle[chooser]));

        engine.chooseGame(chooser, game);
        if (game === "trex") playOutTrexHand(engine);
        else playOutTrickHand(engine);

        const snap = engine.snapshot();
        const isVeryLastHand = block === 3 && game === "trex";
        expect(snap.phase).toBe(isVeryLastHand ? "match_over" : "hand_over");
        if (!isVeryLastHand) engine.continueToNextHand();
      }
    }

    const snap = engine.snapshot();
    expect(snap.blocksCompleted).toBe(3); // rotation happens BEFORE dealing the 4th chooser's hands, not after
    // This fixed scenario is perfectly symmetric: each of the 4 seats gets one
    // turn as chooser (and always wins its own tricks + the same Trex bonus
    // share), so both teams get exactly 2 "self-penalizing" chooser blocks
    // and 2 "benefits from the other side choosing" blocks - net zero each.
    // That makes this a good check of the tie -> no-winner path too.
    expect(snap.scores[0] + snap.scores[2]).toBe(snap.scores[1] + snap.scores[3]);
    expect(snap.winner).toBeNull();
  });

  it("accepts seeded starting scores (e.g. resuming a match)", () => {
    const engine = new TrixEngine({
      deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]),
      scores: { 0: 500, 1: 100, 2: 0, 3: 0 },
    });
    engine.chooseGame(0, "lawtoosh");
    playOutTrickHand(engine);
    expect(engine.snapshot().scores).toEqual({ 0: 500 - 15 * 13, 1: 100, 2: 0, 3: 0 });
  });
});
