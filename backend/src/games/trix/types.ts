/** The 5 sub-games that make up a Trix match. See RULES.md. */
export const TRIX_GAME_TYPES = ["lawtoosh", "diamonds", "queens", "kingOfHearts", "trex"] as const;
export type TrixGameType = (typeof TRIX_GAME_TYPES)[number];

/** The 4 trick-taking (non-Trex) games, each scored differently on capture. */
export type AvoidanceGame = Exclude<TrixGameType, "trex">;

export function isAvoidanceGame(game: TrixGameType): game is AvoidanceGame {
  return game !== "trex";
}
