import { describe, expect, it } from "vitest";
import { cardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { botCardChoice, chooseTrixGame } from "../../src/bots/trixBot";
import { TrixEngine } from "../../src/games/trix/engine";
import { freshDeck } from "../../src/games/trix/deck";
import { TRIX_GAME_TYPES, type TrixGameType } from "../../src/games/trix/types";

const SEATS: SeatIndex[] = [0, 1, 2, 3];
const noMistake = () => 1; // never below any difficulty's mistake chance

function stackedDeck(handsBySeat: Record<SeatIndex, Card[]>): Card[] {
  const deck: Card[] = [];
  for (let k = 0; k < 13; k++) {
    for (const seat of SEATS) deck.push(handsBySeat[seat][k]);
  }
  return deck;
}

function oneSuitPerSeat(suitBySeat: Record<SeatIndex, Suit>): Record<SeatIndex, Card[]> {
  const hands = {} as Record<SeatIndex, Card[]>;
  for (const seat of SEATS) {
    hands[seat] = Array.from({ length: 13 }, (_, i) => ({ suit: suitBySeat[seat], rank: (i + 2) as Card["rank"] }));
  }
  return hands;
}

function fullSuitDeck(soloSeat: SeatIndex, soloSuit: Suit, others: readonly Suit[]): Card[] {
  const suitBySeat = { [soloSeat]: soloSuit } as Record<SeatIndex, Suit>;
  SEATS.filter((s) => s !== soloSeat).forEach((s, i) => (suitBySeat[s] = others[i]));
  return stackedDeck(oneSuitPerSeat(suitBySeat));
}

/**
 * Builds a deck where the given seats hold exactly the specified cards (the
 * only ones that matter for the test); every other seat, and any unfilled
 * slots, are padded with whatever's left in the deck (irrelevant filler).
 */
function customDeck(fixed: Partial<Record<SeatIndex, Card[]>>): Card[] {
  const used = new Set<string>();
  for (const hand of Object.values(fixed)) for (const c of hand ?? []) used.add(cardId(c));
  const pool = freshDeck().filter((c) => !used.has(cardId(c)));

  const hands = {} as Record<SeatIndex, Card[]>;
  let poolIdx = 0;
  for (const seat of SEATS) {
    hands[seat] = [...(fixed[seat] ?? [])];
    while (hands[seat].length < 13) hands[seat].push(pool[poolIdx++]);
  }
  return stackedDeck(hands);
}

describe("chooseTrixGame", () => {
  it("always returns one of the offered games", () => {
    const hand: Card[] = [{ suit: "hearts", rank: 5 }];
    for (const remaining of [TRIX_GAME_TYPES, ["diamonds", "trex"] as TrixGameType[]]) {
      const choice = chooseTrixGame(hand, remaining, { difficulty: "hard", rng: noMistake });
      expect(remaining).toContain(choice);
    }
  });

  it("avoids لطوش with a hand full of high cards, prefers it with only low ones", () => {
    const highHand: Card[] = Array.from({ length: 13 }, (_, i) => ({ suit: "spades" as Suit, rank: (i + 2) as Card["rank"] })).filter(
      (c) => c.rank >= 10,
    );
    const lowHand: Card[] = [
      { suit: "spades", rank: 2 },
      { suit: "clubs", rank: 3 },
    ];
    expect(chooseTrixGame(highHand, ["lawtoosh", "trex"], { difficulty: "hard", rng: noMistake })).toBe("trex");
    expect(chooseTrixGame(lowHand, ["lawtoosh", "trex"], { difficulty: "hard", rng: noMistake })).toBe("lawtoosh");
  });

  it("avoids دينار when the hand is full of diamonds", () => {
    const diamondHeavy: Card[] = [
      { suit: "diamonds", rank: 5 },
      { suit: "diamonds", rank: 9 },
      { suit: "clubs", rank: 2 },
    ];
    expect(chooseTrixGame(diamondHeavy, ["diamonds", "queens"], { difficulty: "hard", rng: noMistake })).toBe("queens");
  });

  it("on 'hard', never takes the random-mistake path even when rng favours it", () => {
    const hand: Card[] = [{ suit: "clubs", rank: 2 }];
    // rng()=0 would trigger a mistake on easy/medium; hard's chance is 0.
    const choice = chooseTrixGame(hand, ["diamonds", "trex"], { difficulty: "hard", rng: () => 0 });
    expect(choice).toBe("diamonds"); // the heuristic pick, not a coin flip
  });
});

describe("botCardChoice - avoidance games", () => {
  it("always returns one of the currently legal moves", () => {
    const engine = new TrixEngine({ deckProvider: () => fullSuitDeck(0, "hearts", ["spades", "diamonds", "clubs"]) });
    engine.chooseGame(0, "lawtoosh");
    const choice = botCardChoice(engine, 0, { difficulty: "hard", rng: noMistake });
    expect(engine.legalMoves(0).map(cardId)).toContain(cardId(choice as Card));
  });

  it("leading دينار with a mixed hand: keeps the diamond, leads a safe card instead", () => {
    // Leading the diamond ourselves risks winning it straight back - everyone
    // who can follow suit will duck under it if they possibly can.
    const seat0Hand: Card[] = [
      { suit: "hearts", rank: 7 }, // makes seat 0 the auto-chooser
      { suit: "hearts", rank: 2 },
      { suit: "hearts", rank: 3 },
      { suit: "diamonds", rank: 9 }, // the one dangerous card - keep it in hand
      { suit: "spades", rank: 2 },
      { suit: "spades", rank: 3 },
      { suit: "spades", rank: 4 },
      { suit: "spades", rank: 5 },
      { suit: "spades", rank: 6 },
      { suit: "spades", rank: 7 },
      { suit: "spades", rank: 8 },
      { suit: "spades", rank: 9 },
      { suit: "spades", rank: 10 },
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 0: seat0Hand }) });
    engine.chooseGame(0, "diamonds");
    const choice = botCardChoice(engine, 0, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).toEqual({ suit: "hearts", rank: 2 });
  });

  it("leading ختيار الكبا while holding the King of Hearts: never leads it voluntarily", () => {
    // The King of Hearts only loses to the Ace - leading it is close to
    // guaranteeing we win our own trick back and eat the 75-point penalty.
    const seat0Hand: Card[] = [
      { suit: "hearts", rank: 7 }, // auto-chooser
      { suit: "hearts", rank: 13 }, // the King of Hearts - must stay in hand
      ...[2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 14].map((rank) => ({ suit: "spades" as Suit, rank: rank as Card["rank"] })),
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 0: seat0Hand }) });
    engine.chooseGame(0, "kingOfHearts");
    const choice = botCardChoice(engine, 0, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).not.toEqual({ suit: "hearts", rank: 13 });
    expect(choice).toEqual({ suit: "spades", rank: 2 });
  });

  it("void with a dangerous card available: dumps it over harmless cards", () => {
    const seat0Hand: Card[] = Array.from({ length: 13 }, (_, i) => ({ suit: "hearts" as Suit, rank: (i + 2) as Card["rank"] }));
    const seat1Hand: Card[] = [
      { suit: "diamonds", rank: 14 }, // dangerous for "diamonds"
      { suit: "clubs", rank: 2 },
      { suit: "clubs", rank: 3 },
      { suit: "clubs", rank: 4 },
      { suit: "clubs", rank: 5 },
      { suit: "clubs", rank: 6 },
      { suit: "clubs", rank: 7 },
      { suit: "clubs", rank: 8 },
      { suit: "clubs", rank: 9 },
      { suit: "clubs", rank: 10 },
      { suit: "clubs", rank: 11 },
      { suit: "clubs", rank: 12 },
      { suit: "clubs", rank: 13 },
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 0: seat0Hand, 1: seat1Hand }) });
    engine.chooseGame(0, "diamonds");
    engine.playCard(0, "hearts-2"); // chooser leads; seat 1 is void in hearts

    const choice = botCardChoice(engine, 1, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).toEqual({ suit: "diamonds", rank: 14 });
  });

  it("forced to follow suit and win: plays the lowest card that still wins", () => {
    const seat0Hand: Card[] = [
      { suit: "hearts", rank: 7 }, // auto-chooser
      { suit: "hearts", rank: 2 }, // led card
      ...Array.from({ length: 11 }, (_, i) => ({ suit: "spades" as Suit, rank: (i + 2) as Card["rank"] })),
    ];
    // Every heart seat 1 holds beats a 2, so it's forced to win no matter what it plays.
    const seat1Hand: Card[] = [
      { suit: "hearts", rank: 3 },
      { suit: "hearts", rank: 9 },
      { suit: "hearts", rank: 14 },
      ...Array.from({ length: 10 }, (_, i) => ({ suit: "clubs" as Suit, rank: (i + 2) as Card["rank"] })),
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 0: seat0Hand, 1: seat1Hand }) });
    engine.chooseGame(0, "lawtoosh");
    engine.playCard(0, "hearts-2");

    const choice = botCardChoice(engine, 1, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).toEqual({ suit: "hearts", rank: 3 }); // lowest of the 3 hearts it holds
  });
});

describe("botCardChoice - avoidance games, partnership awareness", () => {
  it("void, partner is currently winning the trick: keeps the queen, dumps a safe card instead", () => {
    const seat1Hand: Card[] = [
      { suit: "hearts", rank: 7 }, // auto-chooser
      { suit: "hearts", rank: 9 }, // led card - highest heart played so far
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13].map((rank) => ({ suit: "spades" as Suit, rank: rank as Card["rank"] })),
    ];
    const seat2Hand: Card[] = [
      { suit: "hearts", rank: 4 }, // its only heart - loses to seat 1's 9
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14].map((rank) => ({ suit: "clubs" as Suit, rank: rank as Card["rank"] })),
    ];
    const seat3Hand: Card[] = [
      { suit: "spades", rank: 12 }, // dangerous - void of hearts, so this is a free choice
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14].map((rank) => ({ suit: "diamonds" as Suit, rank: rank as Card["rank"] })),
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 1: seat1Hand, 2: seat2Hand, 3: seat3Hand }) });
    engine.chooseGame(1, "queens");
    engine.playCard(1, "hearts-9");
    engine.playCard(2, "hearts-4"); // seat 1 (seat 3's partner) is winning the trick so far

    const choice = botCardChoice(engine, 3, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).toEqual({ suit: "diamonds", rank: 14 }); // NOT the queen - would cost its own team 25 points
  });

  it("following suit and losing, partner is currently winning: keeps the queen, discards a safe loser instead", () => {
    const seat1Hand: Card[] = [
      { suit: "hearts", rank: 7 }, // auto-chooser
      { suit: "hearts", rank: 14 }, // led card - nothing can beat it
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13].map((rank) => ({ suit: "spades" as Suit, rank: rank as Card["rank"] })),
    ];
    const seat2Hand: Card[] = [
      ...[3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((rank) => ({ suit: "diamonds" as Suit, rank: rank as Card["rank"] })),
      { suit: "clubs", rank: 5 },
    ];
    const seat3Hand: Card[] = [
      { suit: "hearts", rank: 12 }, // dangerous, but still loses to seat 1's ace
      { suit: "hearts", rank: 5 }, // safe, also loses
      ...[2, 3, 4, 6, 7, 8, 9, 10, 11, 13].map((rank) => ({ suit: "clubs" as Suit, rank: rank as Card["rank"] })),
      { suit: "diamonds", rank: 2 },
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 1: seat1Hand, 2: seat2Hand, 3: seat3Hand }) });
    engine.chooseGame(1, "queens");
    engine.playCard(1, "hearts-14");
    engine.playCard(2, "diamonds-3"); // off-suit; seat 1 (seat 3's partner) still leads the trick

    const choice = botCardChoice(engine, 3, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).toEqual({ suit: "hearts", rank: 5 }); // NOT the queen of hearts
  });

  it("void, opponent is currently winning the trick: still dumps the dangerous card", () => {
    const seat0Hand: Card[] = Array.from({ length: 13 }, (_, i) => ({ suit: "hearts" as Suit, rank: (i + 2) as Card["rank"] }));
    const seat1Hand: Card[] = [
      { suit: "diamonds", rank: 12 }, // dangerous - void of hearts, opponent (seat 0) is winning
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14].map((rank) => ({ suit: "clubs" as Suit, rank: rank as Card["rank"] })),
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 0: seat0Hand, 1: seat1Hand }) });
    engine.chooseGame(0, "queens");
    engine.playCard(0, "hearts-2"); // chooser leads; seat 1 is void and seat 0 is an opponent, not its partner

    const choice = botCardChoice(engine, 1, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).toEqual({ suit: "diamonds", rank: 12 });
  });
});

describe("botCardChoice - trex", () => {
  // 13 cards: hearts-7 (auto-chooser) + hearts-11 (opens hearts) + 11 spades filler.
  const chooserOpensHeartsHand: Card[] = [
    { suit: "hearts", rank: 7 },
    { suit: "hearts", rank: 11 },
    ...Array.from({ length: 12 }, (_, i) => ({ suit: "spades" as Suit, rank: (i + 2) as Card["rank"] })).filter((c) => c.rank !== 11),
  ];

  it("prefers extending an already-open suit over opening a new one", () => {
    const seat1Hand: Card[] = [
      { suit: "clubs", rank: 11 }, // could open clubs instead
      { suit: "hearts", rank: 10 }, // extends the already-open hearts sequence
      ...Array.from({ length: 12 }, (_, i) => ({ suit: "diamonds" as Suit, rank: (i + 2) as Card["rank"] })).filter((c) => c.rank !== 11),
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 0: chooserOpensHeartsHand, 1: seat1Hand }) });
    engine.chooseGame(0, "trex");
    engine.playCard(0, "hearts-11");

    expect(engine.legalMoves(1).map(cardId).sort()).toEqual(["clubs-11", "hearts-10"].sort());
    const choice = botCardChoice(engine, 1, { difficulty: "hard", rng: noMistake }) as Card;
    expect(choice).toEqual({ suit: "hearts", rank: 10 });
  });

  it("passes (not a card) when no legal move exists", () => {
    // Every diamond except its Jack (so nothing opens or extends anything),
    // plus one club (clubs isn't open either): seat 1 has zero legal plays.
    const seat1Hand: Card[] = [
      ...Array.from({ length: 13 }, (_, i) => ({ suit: "diamonds" as Suit, rank: (i + 2) as Card["rank"] })).filter((c) => c.rank !== 11),
      { suit: "clubs", rank: 5 },
    ];
    const engine = new TrixEngine({ deckProvider: () => customDeck({ 0: chooserOpensHeartsHand, 1: seat1Hand }) });
    engine.chooseGame(0, "trex");
    engine.playCard(0, "hearts-11");

    expect(engine.legalMoves(1)).toEqual([]);
    expect(botCardChoice(engine, 1, { difficulty: "hard", rng: noMistake })).toBe("pass");
  });
});
