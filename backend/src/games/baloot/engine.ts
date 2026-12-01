import { parseCardId, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { freshDeck, shuffle, type BalootRank } from "./deck";
import { biddingOrder, canCallAshkal, isWeakHand } from "./bidding";
import { type ContractType } from "./ranking";
import { isLegalPlay, legalPlays, trickWinner, type PlayedCard } from "./trick";
import {
  cardPoints,
  checkMatchWin,
  scoreDeal,
  LAST_TRICK_BONUS,
  type DealScore,
  type DoublingMultiplier,
  type Team,
} from "./scoring";
import { compareProjects, detectBestProject, hasBaloot, BALOOT_POINTS, type DetectedProject } from "./projects";

export type BalootPhase = "bidding" | "doubling" | "playing" | "hand_over" | "match_over";
export type BalootBidCall = "pass" | "hokum" | "sun" | "ashkal" | "kawesh";
/** A call made during the post-bid doubling window - see RULES.md "الدبل". */
export type DoublingCall = "double" | "triple" | "four" | "gahwa";

const SEATS: SeatIndex[] = [0, 1, 2, 3];

function teamOf(seat: SeatIndex): Team {
  return (seat % 2) as Team;
}

function emptyTeamRecord(): Record<Team, number> {
  return { 0: 0, 1: 0 };
}

export interface BalootOptions {
  dealer?: SeatIndex;
  rng?: () => number;
  /** Starting cumulative match scores (per team); defaults to 0-0 (a fresh match). */
  scores?: Record<Team, number>;
  /**
   * Supplies the 32-card deck for each deal (called once per deal/redeal).
   * Defaults to a shuffled fresh deck. Test seam: return a fixed card order
   * to control exactly which hand each seat receives.
   */
  deckProvider?: () => Card[];
}

export interface BalootSnapshot {
  phase: BalootPhase;
  dealer: SeatIndex;
  biddingRound: 1 | 2;
  biddingOrder: SeatIndex[];
  nextToBid: SeatIndex | null;
  /** Calls made so far in the CURRENT bidding round only (cleared when round 1 moves to round 2). */
  calls: Partial<Record<SeatIndex, BalootBidCall>>;
  contract: ContractType | null;
  /** True if the contract was bought via Ashkal (a Sun-equivalent bid - see RULES.md) rather than a plain Sun call. Display-only; rules treat it identically to Sun. */
  wasAshkal: boolean;
  trumpSuit: Suit | null;
  buyerSeat: SeatIndex | null;
  /** Who physically receives the exposed card + 2 extra cards - the buyer, except under Ashkal where it's the buyer's partner (see RULES.md). */
  exposedCardRecipient: SeatIndex | null;
  exposedCard: Card | null;
  hands: Record<SeatIndex, Card[]>;
  /** The post-bid doubling window's current multiplier (1 = undoubled) - see RULES.md "الدبل". */
  multiplier: DoublingMultiplier;
  /** True once Gahwa has been called - the deal's winner takes the whole match immediately, see finishDeal. */
  isGahwa: boolean;
  /** Only meaningful for a Hokum contract: whether the current Double/Four call declared the hand "locked" (forced-trump even stricter - see RULES.md). Always false outside Hokum, and always false after a Triple/Gahwa call. */
  isLocked: boolean;
  /** Which team must call/decline next in the doubling phase - null outside it. */
  doublingTurn: Team | null;
  /** Calls legal right now in the doubling phase (including "decline") - empty outside it. */
  legalDoublingCalls: (DoublingCall | "decline")[];
  currentTrick: PlayedCard[];
  turnToPlay: SeatIndex | null;
  tricksWonBySeat: Record<SeatIndex, number>;
  /** Raw card points (tricks only, not projects/Baloot) accumulated so far this deal, per team - for live display. */
  teamCardPoints: Record<Team, number>;
  scores: Record<Team, number>;
  matchWinner: Team | null;
  /** The just-finished deal's score breakdown, for display between hands. Null before the first deal finishes. */
  lastDealResult: DealScore | null;
}

/**
 * Pure Baloot rules engine for one full match: deal -> bid -> play -> score,
 * repeated (with dealer rotation) until a team reaches 152 match points. No
 * Colyseus dependency, so it can be driven and asserted on in isolation;
 * `TableRoom` will call `placeBid` / `playCard` and broadcast `snapshot()`
 * once wired up - same pattern as Tarneeb41Engine and TrixEngine.
 *
 * Rules reference: ./RULES.md. Doubling (Double/Triple/Four/Gahwa, with
 * Locked Hokum) is implemented; "Ekka" is the one remaining deferred item
 * (its meaning was never confirmed by research or the product owner - see
 * RULES.md "نطاق المرحلة الأولى").
 */
export class BalootEngine {
  private dealer: SeatIndex;
  private readonly deckProvider: () => Card[];

  private hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  /** Each seat's full 8-card hand as completed after bidding - snapshotted once, used for project/Baloot detection at hand-end (by then `hands` is empty). */
  private originalHands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  /** The 12 cards not yet in any hand after the initial 3+2 deal; stock[0] is the exposed card, stock[1..] are dealt out once someone buys. */
  private stock: Card[] = [];
  private exposedCard: Card | null = null;

  private order: SeatIndex[] = [];
  private biddingRound: 1 | 2 = 1;
  private calls: Partial<Record<SeatIndex, BalootBidCall>> = {};

  private contract: ContractType | null = null;
  private wasAshkal = false;
  private trumpSuit: Suit | null = null;
  private buyerSeat: SeatIndex | null = null;
  private exposedCardRecipient: SeatIndex | null = null;

  private phase: BalootPhase = "bidding";
  private multiplier: DoublingMultiplier = 1;
  private isGahwa = false;
  private isLocked = false;
  /** Whose turn to call/decline in the doubling phase; meaningless outside it. Starts with the defense each deal (see RULES.md). */
  private doublingTurn: Team = 0;
  private currentTrick: PlayedCard[] = [];
  private trickComplete = false;
  private leader: SeatIndex = 0;
  private tricksWonBySeat: Record<SeatIndex, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  private teamCardPoints: Record<Team, number> = emptyTeamRecord();

  private scores: Record<Team, number>;
  private matchWinner: Team | null = null;
  private lastDealResult: DealScore | null = null;

  constructor(options: BalootOptions = {}) {
    this.dealer = options.dealer ?? 0;
    this.scores = options.scores ?? emptyTeamRecord();
    const rng = options.rng ?? Math.random;
    this.deckProvider = options.deckProvider ?? (() => shuffle(freshDeck(), rng));
    this.dealHand();
  }

  snapshot(): BalootSnapshot {
    return {
      phase: this.phase,
      dealer: this.dealer,
      biddingRound: this.biddingRound,
      biddingOrder: [...this.order],
      nextToBid: this.nextToBid,
      calls: { ...this.calls },
      contract: this.contract,
      wasAshkal: this.wasAshkal,
      trumpSuit: this.trumpSuit,
      buyerSeat: this.buyerSeat,
      exposedCardRecipient: this.exposedCardRecipient,
      exposedCard: this.exposedCard,
      hands: { 0: [...this.hands[0]], 1: [...this.hands[1]], 2: [...this.hands[2]], 3: [...this.hands[3]] },
      multiplier: this.multiplier,
      isGahwa: this.isGahwa,
      isLocked: this.isLocked,
      doublingTurn: this.phase === "doubling" ? this.doublingTurn : null,
      legalDoublingCalls: this.legalDoublingCalls(),
      currentTrick: [...this.currentTrick],
      turnToPlay: this.turnToPlay,
      tricksWonBySeat: { ...this.tricksWonBySeat },
      teamCardPoints: { ...this.teamCardPoints },
      scores: { ...this.scores },
      matchWinner: this.matchWinner,
      lastDealResult: this.lastDealResult,
    };
  }

  /** Deals a fresh 5-card hand to each seat (the rest of the 32-card deck stays in `stock` until someone buys) and exposes the next card. */
  private dealHand(): void {
    // Copied, not used in place: `deckProvider` may return the same array
    // reference every call (a test fixture, say), and `.shift()` below would
    // otherwise mutate it out from under the caller.
    const deck = [...this.deckProvider()];
    if (deck.length !== 32) throw new Error("deckProvider must return exactly 32 cards");

    const order = biddingOrder(this.dealer);
    const hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
    // First batch of 3, then a batch of 2, in dealing order (see RULES.md "الإعداد").
    for (const batchSize of [3, 2]) {
      for (const seat of order) {
        for (let i = 0; i < batchSize; i++) hands[seat].push(deck.shift()!);
      }
    }

    this.hands = hands;
    this.originalHands = { 0: [], 1: [], 2: [], 3: [] };
    this.stock = deck; // remaining 12 cards: deck[0] is the exposed card
    this.exposedCard = deck[0];
    this.order = order;
    this.biddingRound = 1;
    this.calls = {};
    this.contract = null;
    this.wasAshkal = false;
    this.trumpSuit = null;
    this.buyerSeat = null;
    this.exposedCardRecipient = null;
    this.phase = "bidding";
    this.multiplier = 1;
    this.isGahwa = false;
    this.isLocked = false;
    this.currentTrick = [];
    this.trickComplete = false;
    this.tricksWonBySeat = { 0: 0, 1: 0, 2: 0, 3: 0 };
    this.teamCardPoints = emptyTeamRecord();
  }

  private redeal(): void {
    this.dealer = ((this.dealer + 1) % 4) as SeatIndex;
    this.dealHand();
  }

  get nextToBid(): SeatIndex | null {
    if (this.phase !== "bidding") return null;
    return this.order.find((s) => this.calls[s] === undefined) ?? null;
  }

  /** Calls `seat` may legally make right now (empty if it isn't their turn) - for the UI to know which buttons to show. */
  legalCalls(seat: SeatIndex): BalootBidCall[] {
    if (this.nextToBid !== seat) return [];
    const calls: BalootBidCall[] = ["pass", "hokum", "sun"];
    if (canCallAshkal(this.order.indexOf(seat), this.biddingRound)) calls.push("ashkal");
    if (this.biddingRound === 1 && isWeakHand(this.hands[seat])) calls.push("kawesh");
    return calls;
  }

  /**
   * `chosenSuit` is required (and used) only for a Hokum call in bidding
   * round 2, where the buyer may name any suit as trump - a round-1 Hokum
   * always uses the exposed card's suit regardless of this parameter.
   */
  placeBid(seat: SeatIndex, call: BalootBidCall, chosenSuit?: Suit): void {
    if (this.phase !== "bidding") throw new Error("not_bidding_phase");
    if (this.nextToBid !== seat) throw new Error("not_your_turn");
    if (!this.legalCalls(seat).includes(call)) throw new Error("illegal_call");

    if (call === "kawesh") {
      this.redeal();
      return;
    }

    if (call === "pass") {
      this.calls[seat] = "pass";
      if (this.order.every((s) => this.calls[s] === "pass")) {
        if (this.biddingRound === 1) {
          this.biddingRound = 2;
          this.calls = {};
        } else {
          this.redeal();
        }
      }
      return;
    }

    // A buy (Hokum / Sun / Ashkal) ends bidding immediately.
    this.buyerSeat = seat;
    if (call === "hokum") {
      this.contract = "hokum";
      this.trumpSuit = this.biddingRound === 1 ? this.exposedCard!.suit : chosenSuit!;
      this.exposedCardRecipient = seat;
    } else if (call === "sun") {
      this.contract = "sun";
      this.trumpSuit = null;
      this.exposedCardRecipient = seat;
    } else {
      // ashkal: a Sun-equivalent bid, but the partner physically gets the exposed card (see RULES.md).
      this.contract = "sun";
      this.wasAshkal = true;
      this.trumpSuit = null;
      this.exposedCardRecipient = ((seat + 2) % 4) as SeatIndex;
    }

    this.completeHands(this.exposedCardRecipient!);

    // A doubling window always opens for Hokum; for Sun/Ashkal it only opens
    // under the score-split condition (see RULES.md "الدبل") - otherwise
    // skip straight to play, same as if the (unavailable) window were declined.
    if (this.contract === "hokum" || this.canOfferSunDouble()) {
      this.phase = "doubling";
      this.doublingTurn = (teamOf(seat) === 0 ? 1 : 0) as Team; // the defense acts first
    } else {
      this.beginPlay();
    }
  }

  /** Sun/Ashkal only allow a single Double when one team's score is >100 and the other's is <100 at the start of this deal (see RULES.md "الدبل"). */
  private canOfferSunDouble(): boolean {
    const [a, b] = [this.scores[0], this.scores[1]];
    return (a > 100 && b < 100) || (b > 100 && a < 100);
  }

  /** Calls (including "decline") legal right now in the doubling phase - empty outside it. */
  private legalDoublingCalls(): (DoublingCall | "decline")[] {
    if (this.phase !== "doubling") return [];
    if (this.contract !== "hokum") return ["decline", "double"]; // Sun/Ashkal: one call, no escalation
    switch (this.multiplier) {
      case 1:
        return ["decline", "double"];
      case 2:
        return ["decline", "triple"];
      case 3:
        return ["decline", "four"];
      default: // 4
        return ["decline", "gahwa"];
    }
  }

  /**
   * Responds in the doubling window - either team member of `doublingTurn`
   * may act (no seat-order rotation within the team, unlike normal bidding -
   * see RULES.md). `locked` only matters for a Hokum "double"/"four" call;
   * ignored otherwise.
   */
  placeDoublingCall(seat: SeatIndex, call: DoublingCall | "decline", locked = false): void {
    if (this.phase !== "doubling") throw new Error("not_doubling_phase");
    if (teamOf(seat) !== this.doublingTurn) throw new Error("not_your_turn");
    if (!this.legalDoublingCalls().includes(call)) throw new Error("illegal_doubling_call");

    if (call === "decline") {
      this.beginPlay();
      return;
    }
    if (call === "double") {
      this.multiplier = 2;
      this.isLocked = this.contract === "hokum" && locked;
    } else if (call === "triple") {
      this.multiplier = 3;
      this.isLocked = false; // Triple is always open (see RULES.md)
    } else if (call === "four") {
      this.multiplier = 4;
      this.isLocked = locked;
    } else {
      // gahwa - terminal, always open, no further response possible.
      this.isGahwa = true;
      this.isLocked = false;
      this.beginPlay();
      return;
    }

    if (this.contract !== "hokum") {
      this.beginPlay(); // Sun/Ashkal: a single Double is the whole window
      return;
    }
    this.doublingTurn = this.doublingTurn === 0 ? 1 : 0;
  }

  private beginPlay(): void {
    this.phase = "playing";
    this.leader = this.order[0]; // always the dealer's right, never necessarily the buyer (see RULES.md)
  }

  /** Deals the remaining stock: the recipient gets the exposed card + 2 hidden cards, everyone else gets 3 hidden cards each. */
  private completeHands(recipient: SeatIndex): void {
    this.hands[recipient].push(this.stock[0], this.stock[1], this.stock[2]);
    let i = 3;
    for (const seat of SEATS) {
      if (seat === recipient) continue;
      this.hands[seat].push(this.stock[i], this.stock[i + 1], this.stock[i + 2]);
      i += 3;
    }
    for (const seat of SEATS) this.originalHands[seat] = [...this.hands[seat]];
  }

  get turnToPlay(): SeatIndex | null {
    if (this.phase !== "playing" || this.trickComplete) return null;
    if (this.currentTrick.length === 0) return this.leader;
    const last = this.currentTrick[this.currentTrick.length - 1].seat;
    return ((last + 1) % 4) as SeatIndex;
  }

  legalMoves(seat: SeatIndex): Card[] {
    if (this.turnToPlay !== seat) return [];
    return legalPlays(seat, this.hands[seat], this.currentTrick, this.contract!, this.trumpSuit);
  }

  playCard(seat: SeatIndex, playedCardId: string): void {
    if (this.phase !== "playing") throw new Error("not_playing_phase");
    if (this.turnToPlay !== seat) throw new Error("not_your_turn");

    const card = parseCardId(playedCardId);
    if (!card) throw new Error("invalid_card");

    const hand = this.hands[seat];
    const idx = hand.findIndex((c) => c.suit === card.suit && c.rank === card.rank);
    if (idx === -1) throw new Error("card_not_in_hand");
    if (!isLegalPlay(seat, hand, this.currentTrick, this.contract!, this.trumpSuit, card)) throw new Error("illegal_play");

    hand.splice(idx, 1);
    this.currentTrick.push({ seat, card });

    if (this.currentTrick.length < 4) return;

    const winner = trickWinner(this.currentTrick, this.contract!, this.trumpSuit);
    const trickPoints = this.currentTrick.reduce((sum, p) => sum + cardPoints(p.card.rank as BalootRank, p.card.suit, this.contract!, this.trumpSuit), 0);
    this.tricksWonBySeat[winner]++;
    this.teamCardPoints[teamOf(winner)] += trickPoints;
    if (SEATS.every((s) => this.hands[s].length === 0)) {
      this.teamCardPoints[teamOf(winner)] += LAST_TRICK_BONUS;
    }
    this.leader = winner;
    this.trickComplete = true;
  }

  /**
   * Clears a just-completed trick and continues: the winner leads the next
   * trick, or - if that was the deal's 8th trick - the deal is scored. Kept
   * as an explicit step (like `startNextHand`) so a caller can hold the
   * finished trick on screen for a moment before it disappears.
   */
  advanceAfterTrick(): void {
    if (!this.trickComplete) throw new Error("trick_not_complete");
    this.currentTrick = [];
    this.trickComplete = false;

    if (SEATS.every((s) => this.hands[s].length === 0)) {
      this.finishDeal();
    }
  }

  private finishDeal(): void {
    const buyerTeam = teamOf(this.buyerSeat!);
    const defenseTeam = (buyerTeam === 0 ? 1 : 0) as Team;

    const declared = SEATS.map((seat) => ({ seat, project: detectBestProject(this.originalHands[seat], this.contract!) })).filter(
      (x): x is { seat: SeatIndex; project: DetectedProject } => x.project !== null,
    );
    const projectPoints = emptyTeamRecord();
    if (declared.length > 0) {
      let best = declared[0];
      for (const candidate of declared.slice(1)) {
        const cmp = compareProjects(candidate.project, best.project);
        if (cmp > 0 || (cmp === 0 && this.order.indexOf(candidate.seat) < this.order.indexOf(best.seat))) best = candidate;
      }
      const winningTeam = teamOf(best.seat);
      // Projects scale with doubling, but capped at ×2 no matter how high the
      // escalation actually went (Triple/Four still only give ×2 - see RULES.md).
      const projectMultiplier = Math.min(this.multiplier, 2);
      for (const candidate of declared) {
        if (teamOf(candidate.seat) === winningTeam) projectPoints[winningTeam] += candidate.project.points * projectMultiplier;
      }
    }

    const balootPoints = emptyTeamRecord();
    for (const seat of SEATS) {
      if (hasBaloot(this.originalHands[seat], this.contract!, this.trumpSuit)) balootPoints[teamOf(seat)] += BALOOT_POINTS;
    }

    const buyerTricks = SEATS.filter((s) => teamOf(s) === buyerTeam).reduce<number>((sum, s) => sum + this.tricksWonBySeat[s], 0);
    const defenseTricks = 8 - buyerTricks;
    const isKaboot = buyerTricks === 8 || defenseTricks === 8;
    const kabootTeam: Team | null = buyerTricks === 8 ? buyerTeam : defenseTricks === 8 ? defenseTeam : null;
    const isReverseKaboot =
      this.contract === "sun" &&
      this.buyerSeat === this.order[0] &&
      buyerTricks === 0 &&
      this.originalHands[this.buyerSeat!].some((c) => c.rank === 14);

    // Success/failure is decided on card points alone (see RULES.md "نتيجة
    // الصفقة") - projects and Baloot are a separate declared-cards contest,
    // awarded to whichever team actually earned them regardless of whether
    // the card-point contract itself succeeded or failed.
    const result = scoreDeal(
      {
        buyerTeam,
        buyerCardPoints: this.teamCardPoints[buyerTeam],
        defenseCardPoints: this.teamCardPoints[defenseTeam],
        contract: this.contract!,
        isKaboot,
        kabootTeam,
        isReverseKaboot,
      },
      this.multiplier,
    );

    const combined: DealScore = {
      team0Points: result.team0Points + projectPoints[0] + balootPoints[0],
      team1Points: result.team1Points + projectPoints[1] + balootPoints[1],
      winningTeam: result.winningTeam,
    };
    this.scores[0] += combined.team0Points;
    this.scores[1] += combined.team1Points;
    this.lastDealResult = combined;

    if (this.isGahwa) {
      // Gahwa: whoever won this deal's card-point contest takes the entire
      // match immediately, regardless of cumulative score (see RULES.md).
      this.matchWinner = result.winningTeam;
      this.phase = "match_over";
      return;
    }

    const check = checkMatchWin(this.scores);
    if (check.winner !== null) {
      this.matchWinner = check.winner;
      this.phase = "match_over";
    } else {
      // A simultaneous exact tie at/above the target (check.needsTiebreakDeal)
      // needs nothing special here - it already resolved to no winner, so the
      // normal next-deal flow below plays exactly the "one more deal" it needs.
      this.phase = "hand_over";
    }
  }

  /** Moves on from a finished deal to a freshly dealt one, rotating the dealer. Explicit step so a caller can show the deal's final score first. */
  startNextHand(): void {
    if (this.phase !== "hand_over") throw new Error("hand_not_over");
    this.redeal();
  }
}
