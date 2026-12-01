import { parseCardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { freshDeck, shuffle } from "./deck";
import { trumpFor } from "./trump";
import { MIN_BID_SUM, biddingOrder, isValidBidValue } from "./bidding";
import { isLegalPlay, trickWinner, type PlayedCard } from "./trick";
import { handScoreDelta, checkWin } from "./scoring";

export type Tarneeb41Phase = "bidding" | "playing" | "hand_over" | "match_over";

const SEATS: SeatIndex[] = [0, 1, 2, 3];

function emptyRecord(): Record<SeatIndex, number> {
  return { 0: 0, 1: 0, 2: 0, 3: 0 };
}

export interface Tarneeb41Options {
  dealer?: SeatIndex;
  rng?: () => number;
  /** Starting cumulative scores; defaults to all zero (a fresh match). */
  scores?: Record<SeatIndex, number>;
  /**
   * Supplies the 52-card deck for each deal (called once per deal/redeal).
   * Defaults to a shuffled fresh deck. Test seam: return a fixed card order
   * to control exactly which hand each seat receives - see test helper
   * `stackedDeck` in engine.test.ts.
   */
  deckProvider?: () => Card[];
}

export interface Tarneeb41Snapshot {
  phase: Tarneeb41Phase;
  dealer: SeatIndex;
  trump: Suit | null;
  revealedCard: Card | null;
  hands: Record<SeatIndex, Card[]>;
  biddingOrder: SeatIndex[];
  bids: Partial<Record<SeatIndex, number>>;
  nextToBid: SeatIndex | null;
  currentTrick: PlayedCard[];
  turnToPlay: SeatIndex | null;
  tricksWon: Record<SeatIndex, number>;
  scores: Record<SeatIndex, number>;
  winThreshold: number;
  winner: 0 | 1 | null;
}

/**
 * Pure Tarneeb 41 rules engine for one full match: deal -> bid -> play ->
 * score, repeated (with dealer rotation) until a team wins. No Colyseus
 * dependency, so it can be driven and asserted on in isolation; `TableRoom`
 * will call `placeBid` / `playCard` and broadcast `snapshot()` once wired up.
 *
 * Rules reference: ./RULES.md (confirmed with the product owner 2026-09-23).
 */
export class Tarneeb41Engine {
  private dealer: SeatIndex;
  private readonly deckProvider: () => Card[];

  private hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  private trump: Suit | null = null;
  private revealedCard: Card | null = null;
  private order: SeatIndex[] = [];
  private bids: Partial<Record<SeatIndex, number>> = {};
  private phase: Tarneeb41Phase = "bidding";
  private currentTrick: PlayedCard[] = [];
  /** True once a trick's 4th card has been played; `currentTrick` stays
   *  populated (and no one can play) until `advanceAfterTrick()` clears it. */
  private trickComplete = false;
  private leader: SeatIndex = 0;
  private tricksWon: Record<SeatIndex, number> = emptyRecord();
  private scores: Record<SeatIndex, number>;
  private winThreshold = 41;
  private winner: 0 | 1 | null = null;

  constructor(options: Tarneeb41Options = {}) {
    this.dealer = options.dealer ?? 0;
    this.scores = options.scores ?? emptyRecord();
    const rng = options.rng ?? Math.random;
    this.deckProvider = options.deckProvider ?? (() => shuffle(freshDeck(), rng));
    this.dealHand();
  }

  snapshot(): Tarneeb41Snapshot {
    return {
      phase: this.phase,
      dealer: this.dealer,
      trump: this.trump,
      revealedCard: this.revealedCard,
      hands: { 0: [...this.hands[0]], 1: [...this.hands[1]], 2: [...this.hands[2]], 3: [...this.hands[3]] },
      biddingOrder: [...this.order],
      bids: { ...this.bids },
      nextToBid: this.nextToBid,
      currentTrick: [...this.currentTrick],
      turnToPlay: this.turnToPlay,
      tricksWon: { ...this.tricksWon },
      scores: { ...this.scores },
      winThreshold: this.winThreshold,
      winner: this.winner,
    };
  }

  /** Deals a fresh 13-card hand to each seat and reveals a new trump card. */
  private dealHand(): void {
    const deck = this.deckProvider();
    if (deck.length !== 52) throw new Error("deckProvider must return exactly 52 cards");

    const order = biddingOrder(this.dealer); // deal rotation mirrors the bidding order (see RULES.md)
    const hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
    deck.forEach((card, i) => hands[order[i % 4]].push(card));

    const dealerHand = hands[this.dealer];
    const revealed = dealerHand[dealerHand.length - 1];

    this.hands = hands;
    this.revealedCard = revealed;
    this.trump = trumpFor(revealed.suit);
    this.order = order;
    this.bids = {};
    this.phase = "bidding";
    this.currentTrick = [];
    this.trickComplete = false;
    this.leader = order[0];
    this.tricksWon = emptyRecord();
  }

  get nextToBid(): SeatIndex | null {
    if (this.phase !== "bidding") return null;
    return this.order.find((s) => this.bids[s] === undefined) ?? null;
  }

  placeBid(seat: SeatIndex, value: number): void {
    if (this.phase !== "bidding") throw new Error("not_bidding_phase");
    if (this.nextToBid !== seat) throw new Error("not_your_turn");
    if (!isValidBidValue(value)) throw new Error("invalid_bid_value");

    this.bids[seat] = value;
    if (this.order.some((s) => this.bids[s] === undefined)) return;

    const sum = this.order.reduce<number>((total, s) => total + (this.bids[s] ?? 0), 0);
    if (sum < MIN_BID_SUM) {
      this.dealHand(); // redeal: same dealer, fresh trump (RULES.md)
    } else {
      this.phase = "playing";
      this.leader = this.order[0]; // first bidder leads the first trick
    }
  }

  get turnToPlay(): SeatIndex | null {
    if (this.phase !== "playing" || this.trickComplete) return null;
    if (this.currentTrick.length === 0) return this.leader;
    const last = this.currentTrick[this.currentTrick.length - 1].seat;
    return ((last + 1) % 4) as SeatIndex;
  }

  /** Cards `seat` may legally play right now (empty if it isn't their turn). */
  legalMoves(seat: SeatIndex): Card[] {
    if (this.turnToPlay !== seat) return [];
    const ledSuit = this.currentTrick.length > 0 ? this.currentTrick[0].card.suit : null;
    return this.hands[seat].filter((c) => isLegalPlay(this.hands[seat], ledSuit, c));
  }

  playCard(seat: SeatIndex, playedCardId: string): void {
    if (this.phase !== "playing") throw new Error("not_playing_phase");
    if (this.turnToPlay !== seat) throw new Error("not_your_turn");

    const card = parseCardId(playedCardId);
    if (!card) throw new Error("invalid_card");

    const hand = this.hands[seat];
    const idx = hand.findIndex((c) => c.suit === card.suit && c.rank === card.rank);
    if (idx === -1) throw new Error("card_not_in_hand");

    const ledSuit = this.currentTrick.length > 0 ? this.currentTrick[0].card.suit : null;
    if (!isLegalPlay(hand, ledSuit, card)) throw new Error("must_follow_suit");

    hand.splice(idx, 1);
    this.currentTrick.push({ seat, card });

    if (this.currentTrick.length < 4) return;

    // Resolve the trick, but leave it on `currentTrick` (and `turnToPlay`
    // null) until `advanceAfterTrick()` - the caller decides when it's been
    // shown long enough before it disappears from the table.
    const winner = trickWinner(this.currentTrick, this.trump!);
    this.tricksWon[winner]++;
    this.leader = winner;
    this.trickComplete = true;
  }

  /**
   * Clears a just-completed trick (all 4 cards, visible via `snapshot()`)
   * and continues: the winner leads the next trick, or - if that was the
   * hand's 13th trick - the hand is scored. Kept as an explicit step (like
   * `startNextHand`) so a caller can hold the finished trick on screen for a
   * moment before it disappears.
   */
  advanceAfterTrick(): void {
    if (!this.trickComplete) throw new Error("trick_not_complete");
    this.currentTrick = [];
    this.trickComplete = false;

    if (SEATS.every((s) => this.hands[s].length === 0)) {
      this.finishHand();
    }
  }

  private finishHand(): void {
    for (const seat of SEATS) {
      this.scores[seat] += handScoreDelta(this.bids[seat] ?? 0, this.tricksWon[seat]);
    }

    const result = checkWin(this.scores, this.winThreshold);
    this.winThreshold = result.nextThreshold;

    if (result.winner !== null) {
      this.winner = result.winner;
      this.phase = "match_over";
    } else {
      this.phase = "hand_over";
    }
  }

  /**
   * Moves on from a finished hand to a freshly dealt one, rotating the
   * dealer. Kept as an explicit step (rather than automatic) so a caller can
   * show the hand's final scores before the next deal happens.
   */
  startNextHand(): void {
    if (this.phase !== "hand_over") throw new Error("hand_not_over");
    this.dealer = ((this.dealer + 1) % 4) as SeatIndex;
    this.dealHand();
  }
}
