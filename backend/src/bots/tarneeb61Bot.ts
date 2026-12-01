import { SUITS, type BotDifficulty, type Card, type SeatIndex, type Suit } from "@dinari/shared";
import { MAX_BID, MIN_BID } from "../games/tarneeb61/bidding";
import type { Tarneeb61Engine } from "../games/tarneeb61/engine";
import type { PlayedCard } from "../games/tarneeb61/trick";

/**
 * Simple rule-based Tarneeb 61 bot (v1 - see games/tarneeb61/RULES.md). Since
 * trump isn't known until the auction's winner names it (unlike Tarneeb41's
 * dealer-revealed trump), bidding strength is estimated from the bot's own
 * best suit - the one it would name as trump if it won. Not real
 * card-counting AI - same "good enough, not perfect" bar as the other bots.
 *
 * `difficulty` controls how often the bot ignores its heuristic and acts
 * randomly instead, same convention as `tarneeb41Bot.ts`/`balootBot.ts`.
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

function suitLength(hand: readonly Card[], suit: Suit): number {
  return hand.filter((c) => c.suit === suit).length;
}

function highCardCount(hand: readonly Card[]): number {
  return hand.filter((c) => c.rank >= 11).length; // J, Q, K, A, wherever they sit
}

/** The suit the bot would name as trump if it won the auction - its longest suit. */
export function bestSuit(hand: readonly Card[]): Suit {
  return SUITS.reduce((best, s) => (suitLength(hand, s) > suitLength(hand, best) ? s : best));
}

/** How many tricks the bot thinks its hand is worth, using its best (would-be-trump) suit. */
function estimateHandValue(hand: readonly Card[]): number {
  const suit = bestSuit(hand);
  const length = suitLength(hand, suit);
  const raw = MIN_BID + (length - 4) * 0.9 + highCardCount(hand) * 0.4;
  return Math.min(MAX_BID, Math.max(MIN_BID, Math.round(raw)));
}

/**
 * Decides whether to raise the auction or pass. `currentHighestBid` is 0 if
 * nobody has bid yet (matches `snapshot().highestBid`). Raises by the
 * minimum legal amount, never past its own hand-value estimate - a cautious,
 * human-like "just outbid the table" style rather than jumping straight to
 * its ceiling.
 */
export function chooseTarneeb61Bid(hand: readonly Card[], currentHighestBid: number, options: BotOptions): number | "pass" {
  const rng = options.rng ?? Math.random;
  const estimate = estimateHandValue(hand);

  if (makesAMistake(options.difficulty, rng)) {
    if (currentHighestBid >= MAX_BID || rng() < 0.5) return "pass";
    return Math.max(MIN_BID, currentHighestBid + 1);
  }

  const nextBid = Math.max(MIN_BID, currentHighestBid + 1);
  if (nextBid > MAX_BID || nextBid > estimate) return "pass";
  return nextBid;
}

/** Names trump after winning the auction - its longest (strongest) suit. */
export function chooseTarneeb61Trump(hand: readonly Card[]): Suit {
  return bestSuit(hand);
}

/** True if `candidate` currently beats `current` as the best card played so far in the trick. */
function beats(candidate: Card, current: Card, trump: Suit): boolean {
  const candidateTrump = candidate.suit === trump;
  const currentTrump = current.suit === trump;
  if (candidateTrump !== currentTrump) return candidateTrump;
  if (candidate.suit !== current.suit) return false; // off-suit, non-trump: can never win
  return candidate.rank > current.rank;
}

function bestSoFar(trick: readonly PlayedCard[], trump: Suit): Card {
  return trick.reduce((best, p) => (beats(p.card, best.card, trump) ? p : best)).card;
}

/** Picks the card `seat` should play right now. Throws if it isn't their turn. */
export function chooseTarneeb61Card(engine: Tarneeb61Engine, seat: SeatIndex, options: BotOptions): Card {
  const rng = options.rng ?? Math.random;
  const moves = engine.legalMoves(seat);
  if (moves.length === 0) throw new Error("bot has no legal moves");
  if (moves.length === 1) return moves[0];
  if (makesAMistake(options.difficulty, rng)) return randomOf(moves, rng);

  const snapshot = engine.snapshot();
  const trump = snapshot.trump!; // always set once play begins
  const sorted = [...moves].sort((a, b) => a.rank - b.rank);

  if (snapshot.currentTrick.length === 0) {
    // Leading: play a middling non-trump card, saving trumps for later.
    const nonTrump = sorted.filter((c) => c.suit !== trump);
    return nonTrump[Math.floor(nonTrump.length / 2)] ?? sorted[0];
  }

  const best = bestSoFar(snapshot.currentTrick, trump);
  const winners = sorted.filter((c) => beats(c, best, trump));
  return winners[0] ?? sorted[0]; // cheapest winner, or dump the lowest if none wins
}
