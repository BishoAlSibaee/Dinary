import { RANKS, SUITS, type Card } from "@dinari/shared";

/**
 * A standard 52-card deck (no jokers). Duplicated from the other games'
 * deck.ts on purpose - each game engine stays fully self-contained (see
 * games/README.md).
 */
export function freshDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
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
