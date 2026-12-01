import type { Card, SeatIndex, Suit } from "@dinari/shared";
import type { BalootRank } from "./deck";
import { type ContractType, trickRank } from "./ranking";

export interface PlayedCard {
  seat: SeatIndex;
  card: Card;
}

/** Baloot is always played in fixed partnerships - seats 0+2 vs 1+3 (see RULES.md). */
function partnerOf(seat: SeatIndex): SeatIndex {
  return ((seat + 2) % 4) as SeatIndex;
}

/**
 * Winner of a trick given any non-empty prefix of its plays (in play order) -
 * works identically for a completed 4-card trick or a still-in-progress one,
 * which `legalPlays` below relies on to find "who's currently winning."
 * Highest trump if any was played, otherwise the highest card of the led suit.
 */
export function trickWinner(trick: readonly PlayedCard[], contract: ContractType, trumpSuit: Suit | null): SeatIndex {
  const ledSuit = trick[0].card.suit;
  const isTrump = (c: Card) => contract === "hokum" && c.suit === trumpSuit;
  const trumped = trick.filter((p) => isTrump(p.card));
  const contest = trumped.length > 0 ? trumped : trick.filter((p) => p.card.suit === ledSuit);
  return contest.reduce((best, p) =>
    trickRank(p.card.rank as BalootRank, p.card.suit, contract, trumpSuit) > trickRank(best.card.rank as BalootRank, best.card.suit, contract, trumpSuit)
      ? p
      : best,
  ).seat;
}

/**
 * Legal cards `seat` may play, given their `hand`, the trick so far, and the
 * deal's contract. Mirrors RULES.md "اللعب":
 *  - Must follow the led suit if holding one - no exceptions, even in Hokum.
 *  - Sun, void of led suit: anything goes (no trump exists).
 *  - Hokum, void of led suit, holding trump:
 *      - Exempt (may play anything) if partner is currently winning the trick.
 *      - Otherwise must trump; if a trump has already been played this trick,
 *        must overtrump it if able, else any trump (including a low one) is
 *        allowed. (RULES.md only documents this explicitly for the trick's
 *        2nd player, sourced from a single reference - generalized here to
 *        whoever is forced to trump, at any position, for internal
 *        consistency: a "must trump but not overtrump" rule for later
 *        positions would let a team trump under its own partner's trump for
 *        no reason, which no cited source actually describes as intentional.)
 */
export function legalPlays(seat: SeatIndex, hand: readonly Card[], trick: readonly PlayedCard[], contract: ContractType, trumpSuit: Suit | null): Card[] {
  if (trick.length === 0) return [...hand];

  const ledSuit = trick[0].card.suit;
  const followers = hand.filter((c) => c.suit === ledSuit);
  if (followers.length > 0) return followers;

  if (contract === "sun" || trumpSuit === null) return [...hand];

  const trumpCards = hand.filter((c) => c.suit === trumpSuit);
  if (trumpCards.length === 0) return [...hand]; // void of led suit and out of trump too

  if (trickWinner(trick, contract, trumpSuit) === partnerOf(seat)) return [...hand];

  const trumpsInTrick = trick.filter((p) => p.card.suit === trumpSuit);
  if (trumpsInTrick.length === 0) return trumpCards; // must trump; nothing to beat yet

  const highestTrumpSoFar = Math.max(...trumpsInTrick.map((p) => trickRank(p.card.rank as BalootRank, p.card.suit, contract, trumpSuit)));
  const overtrumps = trumpCards.filter((c) => trickRank(c.rank as BalootRank, c.suit, contract, trumpSuit) > highestTrumpSoFar);
  return overtrumps.length > 0 ? overtrumps : trumpCards;
}

export function isLegalPlay(
  seat: SeatIndex,
  hand: readonly Card[],
  trick: readonly PlayedCard[],
  contract: ContractType,
  trumpSuit: Suit | null,
  card: Card,
): boolean {
  return legalPlays(seat, hand, trick, contract, trumpSuit).some((c) => c.suit === card.suit && c.rank === card.rank);
}
