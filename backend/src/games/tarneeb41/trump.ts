import type { Suit } from "@dinari/shared";

/**
 * Trump is fixed to the suit opposite the dealer's revealed card:
 * hearts <-> diamonds, spades <-> clubs. See RULES.md.
 */
const OPPOSITE_SUIT: Record<Suit, Suit> = {
  hearts: "diamonds",
  diamonds: "hearts",
  spades: "clubs",
  clubs: "spades",
};

export function trumpFor(revealedSuit: Suit): Suit {
  return OPPOSITE_SUIT[revealedSuit];
}
