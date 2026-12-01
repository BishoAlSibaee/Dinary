import { parseCardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { freshDeck, shuffle } from "./deck";
import { MIN_BID, biddingOrder, isValidBidValue } from "./bidding";
import { isLegalPlay, trickWinner, type PlayedCard } from "./trick";
import { checkMatchWin, scoreDeal, type DealScore, type Team } from "./scoring";

export type Tarneeb61Phase = "bidding" | "naming_trump" | "playing" | "hand_over" | "match_over";

const SEATS: SeatIndex[] = [0, 1, 2, 3];

function teamOf(seat: SeatIndex): Team {
  return (seat % 2) as Team;
}

function emptyTeamRecord(): Record<Team, number> {
  return { 0: 0, 1: 0 };
}

function emptySeatRecord(): Record<SeatIndex, number> {
  return { 0: 0, 1: 0, 2: 0, 3: 0 };
}

export interface Tarneeb61Options {
  dealer?: SeatIndex;
  rng?: () => number;
  /** Starting cumulative match scores (per team); defaults to 0-0 (a fresh match). */
  scores?: Record<Team, number>;
  /**
   * Supplies the 52-card deck for each deal (called once per deal/redeal).
   * Defaults to a shuffled fresh deck. Test seam: return a fixed card order
   * to control exactly which hand each seat receives - see `stackedDeck` in
   * engine.test.ts.
   */
  deckProvider?: () => Card[];
}

export interface Tarneeb61Snapshot {
  phase: Tarneeb61Phase;
  dealer: SeatIndex;
  hands: Record<SeatIndex, Card[]>;
  biddingOrder: SeatIndex[];
  /** Seats that have permanently exited this deal's auction (see RULES.md "المزايدة"). */
  passed: Record<SeatIndex, boolean>;
  highestBid: number;
  highestBidder: SeatIndex | null;
  /** Whose turn it is to bid or pass. Null once bidding has ended. */
  nextToBid: SeatIndex | null;
  /** The sole remaining (non-passed) bidder, once the auction has ended - names trump next, then leads the first trick. */
  bidderSeat: SeatIndex | null;
  /** The winning bid (7-13). Null until the auction ends. */
  contract: number | null;
  trump: Suit | null;
  currentTrick: PlayedCard[];
  turnToPlay: SeatIndex | null;
  tricksWonBySeat: Record<SeatIndex, number>;
  scores: Record<Team, number>;
  matchWinner: Team | null;
  /** The just-finished deal's score breakdown, for display between hands. Null before the first deal finishes. */
  lastDealResult: DealScore | null;
}

/**
 * Pure "classic" Tarneeb 61 rules engine for one full match: deal -> bid
 * (competitive auction) -> name trump -> play -> score, repeated (with
 * dealer rotation on completed deals) until a team reaches 61 match points.
 * No Colyseus dependency - `TableRoom` will call `placeBid` / `nameTrump` /
 * `playCard` and broadcast `snapshot()`, same pattern as the other engines.
 *
 * Rules reference: ./RULES.md. This is a genuinely different game from
 * Tarneeb41Engine (individual bidding/scoring, dealer-revealed trump) - see
 * RULES.md "خلفية مهمة". Doubling/redoubling is out of scope - see RULES.md.
 */
export class Tarneeb61Engine {
  private dealer: SeatIndex;
  private readonly deckProvider: () => Card[];

  private hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  private order: SeatIndex[] = [];

  private passed: Record<SeatIndex, boolean> = { 0: false, 1: false, 2: false, 3: false };
  private highestBid = MIN_BID - 1;
  private highestBidder: SeatIndex | null = null;
  private turn: SeatIndex = 0;

  private bidderSeat: SeatIndex | null = null;
  private contract: number | null = null;
  private trump: Suit | null = null;

  private phase: Tarneeb61Phase = "bidding";
  private currentTrick: PlayedCard[] = [];
  private trickComplete = false;
  private leader: SeatIndex = 0;
  private tricksWonBySeat: Record<SeatIndex, number> = emptySeatRecord();

  private scores: Record<Team, number>;
  private matchWinner: Team | null = null;
  private lastDealResult: DealScore | null = null;

  constructor(options: Tarneeb61Options = {}) {
    this.dealer = options.dealer ?? 0;
    this.scores = options.scores ?? emptyTeamRecord();
    const rng = options.rng ?? Math.random;
    this.deckProvider = options.deckProvider ?? (() => shuffle(freshDeck(), rng));
    this.dealHand();
  }

  snapshot(): Tarneeb61Snapshot {
    return {
      phase: this.phase,
      dealer: this.dealer,
      hands: { 0: [...this.hands[0]], 1: [...this.hands[1]], 2: [...this.hands[2]], 3: [...this.hands[3]] },
      biddingOrder: [...this.order],
      passed: { ...this.passed },
      highestBid: this.highestBidder === null ? 0 : this.highestBid,
      highestBidder: this.highestBidder,
      nextToBid: this.nextToBid,
      bidderSeat: this.bidderSeat,
      contract: this.contract,
      trump: this.trump,
      currentTrick: [...this.currentTrick],
      turnToPlay: this.turnToPlay,
      tricksWonBySeat: { ...this.tricksWonBySeat },
      scores: { ...this.scores },
      matchWinner: this.matchWinner,
      lastDealResult: this.lastDealResult,
    };
  }

  /** Deals a fresh 13-card hand to each seat. No card is revealed - trump is named by the auction's winner (see RULES.md). */
  private dealHand(): void {
    const deck = [...this.deckProvider()];
    if (deck.length !== 52) throw new Error("deckProvider must return exactly 52 cards");

    const order = biddingOrder(this.dealer);
    const hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
    deck.forEach((card, i) => hands[order[i % 4]].push(card));

    this.hands = hands;
    this.order = order;
    this.passed = { 0: false, 1: false, 2: false, 3: false };
    this.highestBid = MIN_BID - 1;
    this.highestBidder = null;
    this.turn = order[0];
    this.bidderSeat = null;
    this.contract = null;
    this.trump = null;
    this.phase = "bidding";
    this.currentTrick = [];
    this.trickComplete = false;
    this.leader = order[0];
    this.tricksWonBySeat = emptySeatRecord();
  }

  /** Same dealer re-deals (both for a no-bid auction and, via `startNextHand`, is NOT used for a completed deal - see RULES.md). */
  private redeal(): void {
    this.dealHand();
  }

  get nextToBid(): SeatIndex | null {
    if (this.phase !== "bidding") return null;
    return this.turn;
  }

  /** Seats still active in this deal's auction (haven't passed yet). */
  private activeSeats(): SeatIndex[] {
    return this.order.filter((s) => !this.passed[s]);
  }

  private nextActiveSeatAfter(seat: SeatIndex): SeatIndex {
    const idx = this.order.indexOf(seat);
    for (let step = 1; step <= 4; step++) {
      const candidate = this.order[(idx + step) % 4];
      if (!this.passed[candidate]) return candidate;
    }
    throw new Error("no_active_seats_left");
  }

  /**
   * `bid` is either a strictly-higher bid value (7-13) or `"pass"` (a
   * permanent exit from this deal's auction - see RULES.md "المزايدة").
   */
  placeBid(seat: SeatIndex, bid: number | "pass"): void {
    if (this.phase !== "bidding") throw new Error("not_bidding_phase");
    if (this.turn !== seat) throw new Error("not_your_turn");

    if (bid === "pass") {
      this.passed[seat] = true;
    } else {
      if (!isValidBidValue(bid)) throw new Error("invalid_bid_value");
      if (bid <= this.highestBid) throw new Error("bid_too_low");
      this.highestBid = bid;
      this.highestBidder = seat;
    }

    const active = this.activeSeats();
    if (active.length === 0) {
      this.redeal(); // all four passed with no bid at all (RULES.md)
      return;
    }
    if (active.length === 1 && this.highestBidder !== null) {
      // The lone remaining bidder wins the auction immediately - no need to wait for their own turn to come back around.
      this.bidderSeat = this.highestBidder;
      this.contract = this.highestBid;
      this.phase = "naming_trump";
      return;
    }
    this.turn = this.nextActiveSeatAfter(seat);
  }

  /** The auction's winner names trump directly (no dealer-card-reveal - see RULES.md), then leads the first trick. */
  nameTrump(seat: SeatIndex, suit: Suit): void {
    if (this.phase !== "naming_trump") throw new Error("not_naming_trump_phase");
    if (this.bidderSeat !== seat) throw new Error("not_your_turn");

    this.trump = suit;
    this.phase = "playing";
    this.leader = seat; // winning bidder leads first trick (RULES.md decision, medium confidence)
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
    this.tricksWonBySeat[winner]++;
    this.leader = winner;
    this.trickComplete = true;
  }

  /**
   * Clears a just-completed trick and continues: the winner leads the next
   * trick, or - if that was the deal's 13th trick - the deal is scored. Kept
   * as an explicit step so a caller can hold the finished trick on screen for
   * a moment before it disappears.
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
    const bidderTeam = teamOf(this.bidderSeat!);
    const bidderTricks = SEATS.filter((s) => teamOf(s) === bidderTeam).reduce<number>((sum, s) => sum + this.tricksWonBySeat[s], 0);

    const result = scoreDeal({ bidderTeam, contract: this.contract!, bidderTricks });
    this.scores[0] += result.team0Points;
    this.scores[1] += result.team1Points;
    this.lastDealResult = result;

    const check = checkMatchWin(this.scores);
    if (check.winner !== null) {
      this.matchWinner = check.winner;
      this.phase = "match_over";
    } else {
      this.phase = "hand_over";
    }
  }

  /**
   * Moves on from a finished deal to a freshly dealt one, rotating the
   * dealer. Explicit step so a caller can show the deal's final score first.
   */
  startNextHand(): void {
    if (this.phase !== "hand_over") throw new Error("hand_not_over");
    this.dealer = ((this.dealer + 1) % 4) as SeatIndex;
    this.dealHand();
  }
}
