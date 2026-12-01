import type { BotDifficulty, Card, SeatIndex, Suit } from "@dinari/shared";
import { MAX_BID, MIN_BID } from "../games/tarneeb41/bidding";
import type { Tarneeb41Engine } from "../games/tarneeb41/engine";
import type { PlayedCard } from "../games/tarneeb41/trick";

/**
 * Simple rule-based Tarneeb 41 bot (v1 - see games/tarneeb41/RULES.md).
 * Not real card-counting AI: it estimates hand strength for bidding, and
 * during play picks the cheapest card that wins the trick so far (or dumps
 * the lowest legal card when it can't win). Good enough for a believable
 * single-player experience; smarter play is a later improvement, not an MVP
 * requirement per the product spec.
 *
 * `difficulty` currently only controls how often the bot ignores its own
 * heuristic and plays a uniformly random legal move instead ("مستويات صعوبة
 * عبر ضبط جودة قرارات البوت" - difficulty tunes decision quality).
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

/** Picks a bid for `hand`, given the trump suit. */
export function botBid(hand: readonly Card[], trump: Suit, options: BotOptions): number {
  const rng = options.rng ?? Math.random;
  if (makesAMistake(options.difficulty, rng)) {
    return MIN_BID + Math.floor(rng() * (MAX_BID - MIN_BID + 1));
  }

  const trumps = hand.filter((c) => c.suit === trump).length;
  const highCards = hand.filter((c) => c.rank >= 11).length; // J, Q, K, A
  const estimate = Math.round(trumps * 0.8 + highCards * 0.5) + MIN_BID;
  return Math.min(MAX_BID, Math.max(MIN_BID, estimate));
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
export function botCardChoice(engine: Tarneeb41Engine, seat: SeatIndex, options: BotOptions): Card {
  const rng = options.rng ?? Math.random;
  const moves = engine.legalMoves(seat);
  if (moves.length === 0) throw new Error("bot has no legal moves");
  if (moves.length === 1) return moves[0];
  if (makesAMistake(options.difficulty, rng)) return randomOf(moves, rng);

  const snapshot = engine.snapshot();
  const trump = snapshot.trump!; // always set once bidding starts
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
