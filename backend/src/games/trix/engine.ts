import { parseCardId, type Card, type SeatIndex } from "@dinari/shared";
import { freshDeck, shuffle } from "./deck";
import { isLegalPlay, trickWinner, type PlayedCard } from "./trick";
import { trickPenalty, TREX_FINISH_BONUS, KING_RANK, QUEEN_RANK, QUEENS_TO_END_HAND } from "./scoring";
import { applyTrexPlay, isLegalTrexPlay, legalTrexMoves, type SuitBounds } from "./trex";
import { TRIX_GAME_TYPES, type TrixGameType } from "./types";

export type TrixPhase = "choosing" | "playing" | "hand_over" | "match_over";

const SEATS: SeatIndex[] = [0, 1, 2, 3];
const HEARTS_SEVEN = { suit: "hearts", rank: 7 } as const;

function emptyScores(): Record<SeatIndex, number> {
  return { 0: 0, 1: 0, 2: 0, 3: 0 };
}

export interface TrixOptions {
  rng?: () => number;
  /**
   * Partners sit opposite (seats 0+2, 1+3) and share a score, same as
   * Tarneeb 41's toggle. When false, all 4 seats are scored (and compared
   * for the win) independently. Defaults to true.
   */
  partnership?: boolean;
  /** Starting per-seat scores; defaults to all zero (a fresh match). */
  scores?: Record<SeatIndex, number>;
  /**
   * Supplies the 52-card deck for each deal (called once per hand). Defaults
   * to a shuffled fresh deck. Test seam: return a fixed card order to control
   * exactly which hand each seat receives and who holds the 7 of hearts.
   */
  deckProvider?: () => Card[];
}

export interface TrixSnapshot {
  phase: TrixPhase;
  partnership: boolean;
  /** Seat that picks the sub-game for the current hand (and leads it). */
  currentChooser: SeatIndex;
  /** Of the 5 sub-games, which ones the current chooser hasn't picked yet this block. */
  remainingGames: TrixGameType[];
  currentGame: TrixGameType | null;
  hands: Record<SeatIndex, Card[]>;
  /** Always per-seat; sum by team (partnership) or compare directly (solo) for display/win. */
  scores: Record<SeatIndex, number>;
  turnToPlay: SeatIndex | null;
  /** Trick-based games only (empty for Trex). */
  currentTrick: PlayedCard[];
  /** Trex only. */
  trexBounds: SuitBounds;
  /** Trex only: seats in the order they emptied their hand. */
  trexFinishOrder: SeatIndex[];
  /** How many of the 4 players (chooser blocks) have finished their 5 games. */
  blocksCompleted: number;
  /** The winning seat(s): both partners if `partnership`, one seat solo. Null = tie. */
  winner: SeatIndex[] | null;
}

/**
 * Pure Trix rules engine for one full match: 4 players each pick and play
 * all 5 sub-games in turn (20 hands total), then whichever side has the
 * higher score wins. No Colyseus dependency - see RULES.md (confirmed with
 * the product owner 2026-09-25, updated 2026-09-26) for the full write-up.
 */
export class TrixEngine {
  private readonly deckProvider: () => Card[];
  private readonly partnership: boolean;

  private hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  private phase: TrixPhase = "choosing";
  private currentChooser: SeatIndex = 0;
  private usedGamesThisBlock = new Set<TrixGameType>();
  private blocksCompleted = 0;
  private currentGame: TrixGameType | null = null;
  private scores: Record<SeatIndex, number>;
  private winner: SeatIndex[] | null = null;

  // Trick-based sub-games (لطوش / دينار / بنات / ختيار الكبا).
  private currentTrick: PlayedCard[] = [];
  private leader: SeatIndex = 0;
  private trickComplete = false;
  /** بنات: ends the hand the instant this reaches QUEENS_TO_END_HAND. */
  private queensCapturedThisHand = 0;
  /** ختيار الكبا: ends the hand the instant the King of Hearts is captured. */
  private kingOfHeartsCapturedThisHand = false;

  // Trex.
  private trexBounds: SuitBounds = {};
  private trexFinishOrder: SeatIndex[] = [];
  private trexTurn: SeatIndex = 0;

  constructor(options: TrixOptions = {}) {
    const rng = options.rng ?? Math.random;
    this.deckProvider = options.deckProvider ?? (() => shuffle(freshDeck(), rng));
    this.partnership = options.partnership ?? true;
    this.scores = options.scores ?? emptyScores();
    this.dealNewHand();
    // The very first hand's chooser is whoever holds the 7 of hearts; every
    // later chooser just rotates seat by seat (see continueToNextHand).
    this.currentChooser = this.findHeartsSevenHolder();
  }

  private findHeartsSevenHolder(): SeatIndex {
    const seat = SEATS.find((s) => this.hands[s].some((c) => c.suit === HEARTS_SEVEN.suit && c.rank === HEARTS_SEVEN.rank));
    if (seat === undefined) throw new Error("deck is missing the 7 of hearts");
    return seat;
  }

  snapshot(): TrixSnapshot {
    return {
      phase: this.phase,
      partnership: this.partnership,
      currentChooser: this.currentChooser,
      remainingGames: this.remainingGames,
      currentGame: this.currentGame,
      hands: { 0: [...this.hands[0]], 1: [...this.hands[1]], 2: [...this.hands[2]], 3: [...this.hands[3]] },
      scores: { ...this.scores },
      turnToPlay: this.turnToPlay,
      currentTrick: [...this.currentTrick],
      trexBounds: { ...this.trexBounds },
      trexFinishOrder: [...this.trexFinishOrder],
      blocksCompleted: this.blocksCompleted,
      winner: this.winner ? [...this.winner] : null,
    };
  }

  get remainingGames(): TrixGameType[] {
    return TRIX_GAME_TYPES.filter((g) => !this.usedGamesThisBlock.has(g));
  }

  private dealNewHand(): void {
    const deck = this.deckProvider();
    if (deck.length !== 52) throw new Error("deckProvider must return exactly 52 cards");

    const hands: Record<SeatIndex, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
    deck.forEach((card, i) => hands[(i % 4) as SeatIndex].push(card));

    this.hands = hands;
    this.currentGame = null;
    this.phase = "choosing";
    this.currentTrick = [];
    this.trickComplete = false;
    this.queensCapturedThisHand = 0;
    this.kingOfHeartsCapturedThisHand = false;
    this.trexBounds = {};
    this.trexFinishOrder = [];
  }

  /** Picks the sub-game for the current hand. Only `currentChooser` may call this. */
  chooseGame(seat: SeatIndex, game: TrixGameType): void {
    if (this.phase !== "choosing") throw new Error("not_choosing_phase");
    if (seat !== this.currentChooser) throw new Error("not_your_turn");
    if (this.usedGamesThisBlock.has(game)) throw new Error("game_already_used");

    this.currentGame = game;
    this.usedGamesThisBlock.add(game);
    this.phase = "playing";

    if (game === "trex") {
      this.trexBounds = {};
      this.trexFinishOrder = [];
      this.trexTurn = seat;
    } else {
      this.currentTrick = [];
      this.trickComplete = false;
      this.leader = seat;
    }
  }

  get turnToPlay(): SeatIndex | null {
    if (this.phase !== "playing") return null;
    if (this.currentGame === "trex") return this.trexTurn;
    if (this.trickComplete) return null;
    if (this.currentTrick.length === 0) return this.leader;
    const last = this.currentTrick[this.currentTrick.length - 1].seat;
    return ((last + 1) % 4) as SeatIndex;
  }

  /** Cards `seat` may legally play right now (empty if it isn't their turn). */
  legalMoves(seat: SeatIndex): Card[] {
    if (this.turnToPlay !== seat) return [];
    if (this.currentGame === "trex") return legalTrexMoves(this.hands[seat], this.trexBounds);
    const ledSuit = this.currentTrick.length > 0 ? this.currentTrick[0].card.suit : null;
    return this.hands[seat].filter((c) => isLegalPlay(this.hands[seat], ledSuit, c));
  }

  playCard(seat: SeatIndex, playedCardId: string): void {
    if (this.phase !== "playing") throw new Error("not_playing_phase");
    const card = parseCardId(playedCardId);
    if (!card) throw new Error("invalid_card");

    if (this.currentGame === "trex") this.playTrexCard(seat, card);
    else this.playTrickCard(seat, card);
  }

  /** Trex only: passes when `seat` genuinely has no legal move. */
  pass(seat: SeatIndex): void {
    if (this.phase !== "playing" || this.currentGame !== "trex") throw new Error("not_trex_phase");
    if (this.turnToPlay !== seat) throw new Error("not_your_turn");
    if (legalTrexMoves(this.hands[seat], this.trexBounds).length > 0) throw new Error("legal_move_available");
    this.trexTurn = this.advanceTrexTurn(seat);
  }

  private playTrickCard(seat: SeatIndex, card: Card): void {
    if (this.turnToPlay !== seat) throw new Error("not_your_turn");
    const hand = this.hands[seat];
    const idx = hand.findIndex((c) => c.suit === card.suit && c.rank === card.rank);
    if (idx === -1) throw new Error("card_not_in_hand");

    const ledSuit = this.currentTrick.length > 0 ? this.currentTrick[0].card.suit : null;
    if (!isLegalPlay(hand, ledSuit, card)) throw new Error("must_follow_suit");

    hand.splice(idx, 1);
    this.currentTrick.push({ seat, card });
    if (this.currentTrick.length < 4) return;

    // Resolved, but held open (like Tarneeb 41) until advanceAfterTrick() -
    // the caller decides when the completed trick has been shown long enough.
    const game = this.currentGame as Exclude<TrixGameType, "trex">;
    const winner = trickWinner(this.currentTrick);
    this.scores[winner] -= trickPenalty(game, this.currentTrick);

    // بنات/ختيار الكبا: once their defining card(s) are captured, nothing
    // left in the hand matters - see RULES.md.
    if (game === "queens") {
      this.queensCapturedThisHand += this.currentTrick.filter((p) => p.card.rank === QUEEN_RANK).length;
    } else if (game === "kingOfHearts") {
      if (this.currentTrick.some((p) => p.card.suit === "hearts" && p.card.rank === KING_RANK)) {
        this.kingOfHeartsCapturedThisHand = true;
      }
    }

    this.leader = winner;
    this.trickComplete = true;
  }

  /** Clears a just-completed trick and continues, or scores the hand if it's over. */
  advanceAfterTrick(): void {
    if (!this.trickComplete) throw new Error("trick_not_complete");
    this.currentTrick = [];
    this.trickComplete = false;

    const allEmpty = SEATS.every((s) => this.hands[s].length === 0);
    const endedEarly =
      (this.currentGame === "queens" && this.queensCapturedThisHand >= QUEENS_TO_END_HAND) ||
      (this.currentGame === "kingOfHearts" && this.kingOfHeartsCapturedThisHand);

    if (allEmpty || endedEarly) this.finishSubHand();
  }

  private playTrexCard(seat: SeatIndex, card: Card): void {
    if (this.turnToPlay !== seat) throw new Error("not_your_turn");
    const hand = this.hands[seat];
    const idx = hand.findIndex((c) => c.suit === card.suit && c.rank === card.rank);
    if (idx === -1) throw new Error("card_not_in_hand");
    if (!isLegalTrexPlay(this.trexBounds, card)) throw new Error("illegal_trex_move");

    hand.splice(idx, 1);
    this.trexBounds = applyTrexPlay(this.trexBounds, card);

    if (hand.length === 0) {
      this.trexFinishOrder.push(seat);
      const bonus = TREX_FINISH_BONUS[this.trexFinishOrder.length - 1] ?? 0;
      this.scores[seat] += bonus;
    }

    if (SEATS.every((s) => this.hands[s].length === 0)) {
      this.finishSubHand();
      return;
    }
    this.trexTurn = this.advanceTrexTurn(seat);
  }

  /** Next seat (cyclically) that still holds cards - callers only reach here when at least one seat isn't empty. */
  private advanceTrexTurn(from: SeatIndex): SeatIndex {
    let s = ((from + 1) % 4) as SeatIndex;
    while (this.hands[s].length === 0) {
      s = ((s + 1) % 4) as SeatIndex;
    }
    return s;
  }

  /** Winning seat(s) given the current scores: both partners (partnership) or the lone top seat (solo). Null = tie. */
  private computeWinner(): SeatIndex[] | null {
    if (this.partnership) {
      const team0 = this.scores[0] + this.scores[2];
      const team1 = this.scores[1] + this.scores[3];
      if (team0 === team1) return null;
      return team0 > team1 ? [0, 2] : [1, 3];
    }
    const max = Math.max(...SEATS.map((s) => this.scores[s]));
    const topSeats = SEATS.filter((s) => this.scores[s] === max);
    return topSeats.length === 1 ? topSeats : null;
  }

  private finishSubHand(): void {
    const blockDone = this.usedGamesThisBlock.size === TRIX_GAME_TYPES.length;
    if (blockDone && this.blocksCompleted === 3) {
      this.phase = "match_over";
      this.winner = this.computeWinner();
    } else {
      this.phase = "hand_over";
    }
  }

  /**
   * Moves on from a finished hand: rotates the chooser once they've played
   * all 5 of their games, then deals the next hand. Kept as an explicit step
   * (like Tarneeb 41's `startNextHand`) so a caller can show the hand's
   * score before the next deal happens.
   */
  continueToNextHand(): void {
    if (this.phase !== "hand_over") throw new Error("hand_not_over");
    if (this.usedGamesThisBlock.size === TRIX_GAME_TYPES.length) {
      this.blocksCompleted++;
      this.currentChooser = ((this.currentChooser + 1) % 4) as SeatIndex;
      this.usedGamesThisBlock = new Set();
    }
    this.dealNewHand();
  }
}
