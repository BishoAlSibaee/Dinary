import { SUITS, type Card } from "@dinari/shared";

/** Baloot drops 2-6 from a standard deck - only 7 and up are in play (see RULES.md). */
export type BalootRank = 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export const BALOOT_RANKS: readonly BalootRank[] = [7, 8, 9, 10, 11, 12, 13, 14];

/**
 * A 32-card Baloot deck. Duplicated (not imported) from the other games'
 * deck.ts on purpose - each game engine stays fully self-contained (see
 * games/README.md) - and Baloot's deck is a different size anyway (32 vs 52).
 */
export function freshDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of BALOOT_RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

/**
 * Fisher-Yates shuffle. `rng` returns a float in [0, 1); injectable so tests
 * can drive a deterministic shuffle instead of `Math.random`.
 */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
