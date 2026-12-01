/**
 * Table / room contracts shared between the server and clients.
 *
 * The server never syncs a shared state object for card games, because hands
 * are private. Instead it sends each client its own personalised `TableView`
 * via the `table` message. Everything a client shows is derived from that view.
 */

/** Room name registered on the Colyseus server. */
export const TABLE_ROOM = "table";

export const GAME_IDS = ["tarneeb41", "trix", "baloot", "tarneeb61", "leeka", "conquian"] as const;
export type GameId = (typeof GAME_IDS)[number];

/** The three play modes described in the product spec. */
export const PLAY_MODES = ["solo_bots", "friends", "random"] as const;
export type PlayMode = (typeof PLAY_MODES)[number];

export const BOT_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];

/** Seats are numbered 0..3 counter-clockwise; seats 0+2 and 1+3 are partners. */
export type SeatIndex = 0 | 1 | 2 | 3;
export const SEAT_COUNT = 4;

/** Options a client passes when creating / joining a table room. */
export interface TableOptions {
  game?: GameId;
  mode?: PlayMode;
  /** Solo mode only: play as a team with the bot opposite you (seat + 2). */
  partnership?: boolean;
  botDifficulty?: BotDifficulty;
  /** Display name for the joining player (accounts come in phase 4). */
  name?: string;
  /** Firebase phone-auth ID token. Required for every mode except "solo_bots" - see TableRoom.onAuth. */
  idToken?: string;
}

export interface SeatView {
  seat: SeatIndex;
  occupied: boolean;
  isBot: boolean;
  name: string;
  connected: boolean;
  /** Team index (0 or 1) when playing in partnership mode, otherwise null. */
  team: 0 | 1 | null;
}

export type TablePhase = "waiting" | "ready";

/** Personalised snapshot sent to one client. */
export interface TableView {
  roomId: string;
  game: GameId;
  mode: PlayMode;
  partnership: boolean;
  phase: TablePhase;
  /** Seat of the receiving player. */
  mySeat: SeatIndex;
  seats: SeatView[];
}
