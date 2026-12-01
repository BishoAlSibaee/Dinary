import type { Card, SeatIndex, Suit } from "@dinari/shared";

export interface PlayedCard {
  seat: SeatIndex;
  card: Card;
}

/**
 * A play is legal if it follows the led suit whenever the hand has a card of
 * that suit; otherwise any card is allowed. `ledSuit` is null for the first
 * card of a trick, which is always legal. No trump exists in Trix.
 */
export function isLegalPlay(hand: readonly Card[], ledSuit: Suit | null, card: Card): boolean {
  if (ledSuit === null || card.suit === ledSuit) return true;
  return !hand.some((c) => c.suit === ledSuit);
}

/** Winner of a completed (4-card) trick: highest card of the suit that was led (no trump). */
export function trickWinner(plays: readonly PlayedCard[]): SeatIndex {
  const ledSuit = plays[0].card.suit;
  const contest = plays.filter((p) => p.card.suit === ledSuit);
  return contest.reduce((best, p) => (p.card.rank > best.card.rank ? p : best)).seat;
}
