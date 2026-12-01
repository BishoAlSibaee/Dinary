/**
 * Game events are the bridge between game logic and the localization layer.
 *
 * The server only ever emits an event key plus parameters; each client turns
 * the key into text using the dialect pack the player selected. Game logic
 * must never produce user-facing strings itself.
 */
export const GAME_EVENTS = [
  "event.player_joined",
  "event.player_left",
  "event.bot_joined",
  "event.table_ready",
  "event.bid_placed",
  "event.match_won",
  // Trix-only (from the product spec's dialect example): fires when a player
  // plays شيخ الكبة (the King of Hearts specifically - not "King of trump",
  // and not a Tarneeb 41 event).
  "event.play_king_of_hearts",
  /** Trix-only: the current chooser picked one of the 5 sub-games. */
  "event.game_chosen",
  /** Baloot-only: a player made a bidding call (Hokum/Sun/Ashkal/Kawesh/pass) - the call itself shows up in the live BalootView, this is just the "someone acted" ping. */
  "event.baloot_bid_placed",
  /** Tarneeb 61-only: a player bid or passed in the competitive auction - the value/pass itself shows up in the live Tarneeb61View, this is just the "someone acted" ping. */
  "event.tarneeb61_bid_placed",
  /** Tarneeb 61-only: the auction's winner named the trump suit directly (no dealer-reveal - see RULES.md). */
  "event.tarneeb61_trump_named",
  /** Baloot-only: a player called/declined in the post-bid doubling window (double/triple/four/gahwa/decline) - the call itself shows up in the live BalootView, this is just the "someone acted" ping. */
  "event.baloot_doubling_call",
] as const;
export type GameEventKey = (typeof GAME_EVENTS)[number];

export interface GameEvent {
  key: GameEventKey;
  /** Values substituted into `{placeholders}` of the dialect string. */
  params?: Record<string, string | number>;
  /** Seat the event is about, if any. */
  seat?: number;
}
