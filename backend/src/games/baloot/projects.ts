import { SUITS, type Card, type Suit } from "@dinari/shared";
import type { BalootRank } from "./deck";
import { SEQUENCE_RANK, type ContractType } from "./ranking";

export type ProjectType = "sira" | "fifty" | "hundred" | "fourHundred";

/** Sun's project values are always exactly double Hokum's, for the ones both modes have (see RULES.md). */
export const PROJECT_POINTS: Record<ContractType, Partial<Record<ProjectType, number>>> = {
  hokum: { sira: 2, fifty: 5, hundred: 10 },
  sun: { sira: 4, fifty: 10, hundred: 20, fourHundred: 40 },
};

/** Baloot (King + Queen of trump) is scored independently of the sequence/quad projects below - see RULES.md. */
export const BALOOT_POINTS = 2;

export interface DetectedProject {
  type: ProjectType;
  points: number;
  /** True for a four-of-a-kind "hundred" (beats an equal-value 5-card sequence per RULES.md tie-break). */
  isQuad: boolean;
  /** Highest card by sequence rank - used to break ties between same-type/value projects. */
  topRank: BalootRank;
  cards: Card[];
}

function bySequenceRankAsc(a: Card, b: Card): number {
  return SEQUENCE_RANK[a.rank as BalootRank] - SEQUENCE_RANK[b.rank as BalootRank];
}

/** Maximal same-suit runs of 3+ consecutive cards (by sequence rank, not trick rank) in `hand`. */
function suitRuns(hand: readonly Card[], suit: Suit): Card[][] {
  const cards = hand.filter((c) => c.suit === suit).sort(bySequenceRankAsc);
  const runs: Card[][] = [];
  let current: Card[] = [];
  for (const card of cards) {
    const prev = current[current.length - 1];
    if (prev && SEQUENCE_RANK[card.rank as BalootRank] === SEQUENCE_RANK[prev.rank as BalootRank] + 1) {
      current.push(card);
    } else {
      if (current.length >= 3) runs.push(current);
      current = [card];
    }
  }
  if (current.length >= 3) runs.push(current);
  return runs;
}

function runProjectType(length: number): ProjectType {
  if (length >= 5) return "hundred";
  if (length === 4) return "fifty";
  return "sira";
}

function fourOfRank(hand: readonly Card[], rank: BalootRank): Card[] | null {
  const cards = hand.filter((c) => c.rank === rank);
  return cards.length === 4 ? cards : null;
}

/**
 * Compares two projects per RULES.md's tie-break order: higher point value
 * wins; at equal value a four-of-a-kind beats an equal-value sequence; at
 * equal type, the higher top card (by sequence rank) wins. Returns >0 if `a`
 * beats `b`, <0 if `b` beats `a`, 0 if still exactly tied - the caller (see
 * engine.ts) breaks a true tie by seat priority (closer to dealer's right).
 */
export function compareProjects(a: DetectedProject, b: DetectedProject): number {
  if (a.points !== b.points) return a.points - b.points;
  if (a.isQuad !== b.isQuad) return a.isQuad ? 1 : -1;
  return SEQUENCE_RANK[a.topRank] - SEQUENCE_RANK[b.topRank];
}

/**
 * The single best declared-able project in `hand` - a player only ever
 * declares their best one (see RULES.md "قاعدة واحد بس بكل يد"). Null if the
 * hand has none. Baloot is intentionally NOT included here - it's scored
 * independently of this comparison; check `hasBaloot` separately.
 */
export function detectBestProject(hand: readonly Card[], contract: ContractType): DetectedProject | null {
  const candidates: DetectedProject[] = [];
  const points = PROJECT_POINTS[contract];

  for (const suit of SUITS) {
    for (const run of suitRuns(hand, suit)) {
      // A run longer than 5 just contains a 5-card "hundred" already - use the top 5.
      const effective = run.length > 5 ? run.slice(run.length - 5) : run;
      const type = runProjectType(effective.length);
      const value = points[type];
      if (value === undefined) continue;
      candidates.push({ type, points: value, isQuad: false, topRank: effective[effective.length - 1].rank as BalootRank, cards: effective });
    }
  }

  for (const rank of [10, 11, 12, 13] as BalootRank[]) {
    const quad = fourOfRank(hand, rank);
    if (quad && points.hundred !== undefined) {
      candidates.push({ type: "hundred", points: points.hundred, isQuad: true, topRank: rank, cards: quad });
    }
  }

  if (contract === "sun") {
    const aces = fourOfRank(hand, 14);
    if (aces && points.fourHundred !== undefined) {
      candidates.push({ type: "fourHundred", points: points.fourHundred, isQuad: true, topRank: 14, cards: aces });
    }
  }

  if (candidates.length === 0) return null;
  return candidates.reduce((best, c) => (compareProjects(c, best) > 0 ? c : best));
}

/** True if `hand` holds both the King and Queen of the trump suit (Hokum only - see RULES.md). */
export function hasBaloot(hand: readonly Card[], contract: ContractType, trumpSuit: Suit | null): boolean {
  if (contract !== "hokum" || !trumpSuit) return false;
  const hasKing = hand.some((c) => c.suit === trumpSuit && c.rank === 13);
  const hasQueen = hand.some((c) => c.suit === trumpSuit && c.rank === 12);
  return hasKing && hasQueen;
}
