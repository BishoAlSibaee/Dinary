import type { Card, Suit } from "@dinari/shared";

const JACK_RANK = 11;

/** Lowest/highest rank currently open for a suit; absent = suit not started. */
export type SuitBounds = Partial<Record<Suit, { low: number; high: number }>>;

/**
 * True if `card` can legally be played onto `bounds` right now: a Jack opens
 * an unstarted suit, otherwise the card must extend an open suit's sequence
 * one step down (toward 2) or up (toward Ace). See RULES.md "تركس".
 */
export function isLegalTrexPlay(bounds: SuitBounds, card: Card): boolean {
  const b = bounds[card.suit];
  if (!b) return card.rank === JACK_RANK;
  return card.rank === b.low - 1 || card.rank === b.high + 1;
}

/** Every card in `hand` that's currently a legal Trex play. */
export function legalTrexMoves(hand: readonly Card[], bounds: SuitBounds): Card[] {
  return hand.filter((c) => isLegalTrexPlay(bounds, c));
}

/** Bounds after playing `card` (assumed already legal - see `isLegalTrexPlay`). */
export function applyTrexPlay(bounds: SuitBounds, card: Card): SuitBounds {
  const b = bounds[card.suit];
  const next = { ...bounds };
  if (!b) {
    next[card.suit] = { low: JACK_RANK, high: JACK_RANK };
  } else if (card.rank === b.low - 1) {
    next[card.suit] = { low: card.rank, high: b.high };
  } else {
    next[card.suit] = { low: b.low, high: card.rank };
  }
  return next;
}
