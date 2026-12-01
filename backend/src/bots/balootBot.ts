import { SUITS, type BotDifficulty, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import type { BalootEngine, DoublingCall } from "../games/baloot/engine";
import type { BalootBidCall } from "@dinari/shared";
import type { BalootRank } from "../games/baloot/deck";
import { cardPoints } from "../games/baloot/scoring";
import { trickWinner } from "../games/baloot/trick";

/**
 * Simple rule-based Baloot bot (v1 - see games/baloot/RULES.md). Bids Hokum
 * when it holds strong cards in a suit, Sun/Ashkal with a strong hand
 * overall, Kawesh when eligible and weak, otherwise passes. Plays the lowest
 * legal card when leading or in the middle of a trick, and - as the trick's
 * last player - wins as cheaply as possible if it can. Not real card-counting
 * AI - same "good enough, not perfect" bar as the other bots here.
 *
 * `difficulty` controls how often the bot ignores its heuristic and acts
 * randomly instead, same convention as `tarneeb41Bot.ts`/`trixBot.ts`.
 */
export interface BotOptions {
  difficulty: BotDifficulty;
  rng?: () => number;
}

const MISTAKE_CHANCE: Record<BotDifficulty, number> = { easy: 0.35, medium: 0.15, hard: 0 };

function makesAMistake(difficulty: BotDifficulty, rng: () => number): boolean {
  return rng() < MISTAKE_CHANCE[difficulty];
}

function randomOf<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/** Rough per-card strength for bidding decisions only - not the real trick/sequence rank tables. */
const BID_STRENGTH: Record<BalootRank, number> = { 7: 0, 8: 0, 9: 3, 10: 2, 11: 4, 12: 1, 13: 1, 14: 4 };

function suitStrength(hand: readonly Card[], suit: Suit): number {
  return hand.filter((c) => c.suit === suit).reduce((sum, c) => sum + BID_STRENGTH[c.rank as BalootRank], 0);
}

function bestSuit(hand: readonly Card[]): Suit {
  return SUITS.reduce((best, s) => (suitStrength(hand, s) > suitStrength(hand, best) ? s : best));
}

function handStrength(hand: readonly Card[]): number {
  return SUITS.reduce((sum, s) => sum + suitStrength(hand, s), 0);
}

/** Calling Hokum needs a reasonably strong trump suit; Sun/Ashkal need overall hand strength (no trump to lean on). */
const HOKUM_SUIT_THRESHOLD = 6;
const SUN_HAND_THRESHOLD = 9;

/**
 * Minimum strength (trump-suit strength for Hokum, whole-hand strength for Sun) a team needs
 * before the bot escalates to that doubling level - computed over the final 8-card hand, so these
 * run higher than the 5-card bidding thresholds above. Gahwa ends the match immediately on a loss,
 * so it demands by far the strongest hand.
 */
const DOUBLING_THRESHOLDS: Record<DoublingCall, number> = { double: 8, triple: 12, four: 16, gahwa: 20 };
/** How much stronger than the bare threshold a hand must be before the bot locks a Hokum double/four. */
const LOCK_MARGIN = 4;

export interface BalootBidChoice {
  call: BalootBidCall;
  /** Only meaningful (and required) for a round-2 Hokum call - round 1 always uses the exposed card's suit. */
  suit?: Suit;
}

/** Picks a bidding call for `hand` (the 5-card bidding-phase hand), given what's currently legal. */
export function chooseBalootBid(
  hand: readonly Card[],
  legalCalls: readonly BalootBidCall[],
  exposedSuit: Suit,
  round: 1 | 2,
  options: BotOptions,
): BalootBidChoice {
  const rng = options.rng ?? Math.random;

  if (makesAMistake(options.difficulty, rng)) {
    const call = randomOf(legalCalls, rng);
    return call === "hokum" ? { call, suit: round === 1 ? exposedSuit : bestSuit(hand) } : { call };
  }

  if (legalCalls.includes("hokum")) {
    const suit = round === 1 ? exposedSuit : bestSuit(hand);
    if (suitStrength(hand, suit) >= HOKUM_SUIT_THRESHOLD) return { call: "hokum", suit };
  }
  if (handStrength(hand) >= SUN_HAND_THRESHOLD) {
    if (legalCalls.includes("sun")) return { call: "sun" };
    if (legalCalls.includes("ashkal")) return { call: "ashkal" };
  }
  if (legalCalls.includes("kawesh")) return { call: "kawesh" };
  return { call: "pass" };
}

function cardValue(card: Card, contract: "hokum" | "sun", trumpSuit: Suit | null): number {
  return cardPoints(card.rank as BalootRank, card.suit, contract, trumpSuit);
}

function lowestValue(cards: readonly Card[], contract: "hokum" | "sun", trumpSuit: Suit | null): Card {
  return cards.reduce((lowest, c) => (cardValue(c, contract, trumpSuit) < cardValue(lowest, contract, trumpSuit) ? c : lowest));
}

/** Would `seat` currently win the trick if they played `card` next? */
function wouldWinTrick(engine: BalootEngine, seat: SeatIndex, card: Card): boolean {
  const snap = engine.snapshot();
  const hypothetical = [...snap.currentTrick, { seat, card }];
  return trickWinner(hypothetical, snap.contract!, snap.trumpSuit) === seat;
}

/** Picks `seat`'s next card to play from `engine.legalMoves(seat)`. Throws if it isn't their turn or there are no legal moves. */
export function chooseBalootCard(engine: BalootEngine, seat: SeatIndex, options: BotOptions): Card {
  const rng = options.rng ?? Math.random;
  const moves = engine.legalMoves(seat);
  if (moves.length === 0) throw new Error("bot has no legal moves");
  if (moves.length === 1) return moves[0];
  if (makesAMistake(options.difficulty, rng)) return randomOf(moves, rng);

  const snap = engine.snapshot();
  const contract = snap.contract!;
  const trumpSuit = snap.trumpSuit;

  if (snap.currentTrick.length === 3) {
    // Last to play: win as cheaply as possible if any legal card can; otherwise dump the lowest-value one.
    const winning = moves.filter((c) => wouldWinTrick(engine, seat, c));
    return lowestValue(winning.length > 0 ? winning : moves, contract, trumpSuit);
  }

  // Leading or in the middle: conservative - play the lowest-value legal card, keeping stronger cards in hand.
  return lowestValue(moves, contract, trumpSuit);
}

export interface BalootDoublingChoice {
  call: DoublingCall | "decline";
  /** Only meaningful for a Hokum "double"/"four" call. */
  locked?: boolean;
}

/**
 * Picks `seat`'s call in the post-bid doubling window, given what's currently legal for their team
 * (`engine.snapshot().legalDoublingCalls`). Escalates only when the final 8-card hand clears that
 * level's strength threshold, and locks a Hokum double/four only when comfortably above it -
 * otherwise leaves it open. Same "good enough, not perfect" bar as the other bot heuristics here.
 */
export function chooseBalootDoublingCall(engine: BalootEngine, seat: SeatIndex, options: BotOptions): BalootDoublingChoice {
  const rng = options.rng ?? Math.random;
  const snap = engine.snapshot();
  const legal = snap.legalDoublingCalls;
  if (legal.length === 0) throw new Error("bot has no legal doubling calls");

  const next = legal.find((call) => call !== "decline") as DoublingCall | undefined;
  if (!next) return { call: "decline" };

  if (makesAMistake(options.difficulty, rng)) {
    const call = randomOf(legal, rng);
    return call === "double" || call === "four" ? { call, locked: rng() < 0.5 } : { call };
  }

  const hand = snap.hands[seat];
  const strength = snap.contract === "hokum" && snap.trumpSuit ? suitStrength(hand, snap.trumpSuit) : handStrength(hand);
  if (strength < DOUBLING_THRESHOLDS[next]) return { call: "decline" };

  if (next === "double" || next === "four") {
    const locked = snap.contract === "hokum" && strength >= DOUBLING_THRESHOLDS[next] + LOCK_MARGIN;
    return { call: next, locked };
  }
  return { call: next };
}
