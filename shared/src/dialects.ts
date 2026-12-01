import type { Suit } from "./cards";
import type { GameEventKey } from "./events";

/** Dialects planned for v1. Only "syrian" ships in phase 1. */
export const DIALECTS = ["syrian", "jordanian", "lebanese", "saudi", "emirati", "egyptian"] as const;
export type DialectId = (typeof DIALECTS)[number];

/**
 * Shape of a dialect pack JSON file (see /shared/dialects/<id>.json).
 * Packs are pure data: adding a dialect must not require code changes.
 */
export interface DialectPack {
  id: DialectId;
  displayName: string;
  /** Display names for the fixed suit ids. */
  suits: Record<Suit, string>;
  /** UI labels (buttons, titles...). */
  ui: Record<string, string>;
  /** Commentary text per game event; may contain {placeholders}. */
  events: Record<GameEventKey, string>;
  /** Canned quick-chat messages (phase 3). */
  quickChat: Record<string, string>;
}
