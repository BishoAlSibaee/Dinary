/**
 * Card primitives shared by every game engine.
 *
 * IMPORTANT: suit identifiers are fixed English keys. Arabic suit names differ
 * per dialect (and some words, e.g. "سباتي", mean different suits in different
 * regions), so Arabic words must only ever appear as display values inside
 * dialect packs - never as identifiers.
 */
export const SUITS = ["hearts", "spades", "diamonds", "clubs"] as const;
export type Suit = (typeof SUITS)[number];

/** 2..10 are numeric ranks; 11 = Jack, 12 = Queen, 13 = King, 14 = Ace. */
export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  suit: Suit;
  rank: Rank;
}

/** Compact wire id, e.g. "hearts-14" for the Ace of hearts. */
export type CardId = `${Suit}-${Rank}`;

export function cardId(card: Card): CardId {
  return `${card.suit}-${card.rank}`;
}

export function parseCardId(id: string): Card | null {
  const [suit, rankStr] = id.split("-");
  const rank = Number(rankStr);
  if (!(SUITS as readonly string[]).includes(suit)) return null;
  if (!(RANKS as readonly number[]).includes(rank)) return null;
  return { suit: suit as Suit, rank: rank as Rank };
}
