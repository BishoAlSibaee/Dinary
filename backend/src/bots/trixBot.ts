import type { BotDifficulty, Card, SeatIndex } from "@dinari/shared";
import type { TrixEngine } from "../games/trix/engine";
import type { TrixGameType } from "../games/trix/types";

/**
 * Simple rule-based Trix bot (v1 - see games/trix/RULES.md). Estimates which
 * of the remaining sub-games best fits the bot's hand, then plays defensively
 * (tries never to capture a trick / never to hold a dangerous card) in the
 * 4 avoidance games, and greedily extends sequences in Trex. Not real
 * card-counting AI - same "good enough, not perfect" bar as the Tarneeb bot.
 *
 * `difficulty` controls how often the bot ignores its heuristic and acts
 * randomly instead, same convention as `tarneeb41Bot.ts`.
 */
export interface BotOptions {
  difficulty: BotDifficulty;
  rng?: () => number;
}

const MISTAKE_CHANCE: Record<BotDifficulty, number> = { easy: 0.35, medium: 0.15, hard: 0 };
const QUEEN_RANK = 12;
const KING_RANK = 13;

function makesAMistake(difficulty: BotDifficulty, rng: () => number): boolean {
  return rng() < MISTAKE_CHANCE[difficulty];
}

function randomOf<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/** Lower is safer/more preferred for that game, given this hand. */
function riskScore(hand: readonly Card[], game: TrixGameType): number {
  switch (game) {
    case "lawtoosh":
      // High cards are likelier to win tricks you don't want.
      return hand.filter((c) => c.rank >= 10).length;
    case "diamonds":
      return hand.filter((c) => c.suit === "diamonds").length;
    case "queens":
      return hand.filter((c) => c.rank === QUEEN_RANK).length * 2;
    case "kingOfHearts": {
      const hasKing = hand.some((c) => c.suit === "hearts" && c.rank === KING_RANK);
      if (!hasKing) return 0;
      const heartsCount = hand.filter((c) => c.suit === "hearts").length;
      return heartsCount >= 4 ? 1 : 3; // more hearts of your own = easier to bury the king safely
    }
    case "trex": {
      // Trex rewards finishing fast; a higher average rank means fewer low
      // cards to wait around for others to open sequences downward into.
      const avgRank = hand.reduce((sum, c) => sum + c.rank, 0) / hand.length;
      return 14 - avgRank;
    }
  }
}

/** Picks one of `remainingGames`, based on which best fits `hand`. */
export function chooseTrixGame(hand: readonly Card[], remainingGames: readonly TrixGameType[], options: BotOptions): TrixGameType {
  const rng = options.rng ?? Math.random;
  if (makesAMistake(options.difficulty, rng)) return randomOf(remainingGames, rng);
  return remainingGames.reduce((best, g) => (riskScore(hand, g) < riskScore(hand, best) ? g : best));
}

function isDangerousFor(card: Card, game: TrixGameType): boolean {
  switch (game) {
    case "diamonds":
      return card.suit === "diamonds";
    case "queens":
      return card.rank === QUEEN_RANK;
    case "kingOfHearts":
      return card.suit === "hearts" && card.rank === KING_RANK;
    case "lawtoosh":
    case "trex":
      return false;
  }
}

/** Highest card of `ledSuit` played so far this trick (assumes at least one exists). */
function bestOfLedSuit(engine: TrixEngine, ledSuit: Card["suit"]): Card {
  const ledCards = engine.snapshot().currentTrick.filter((p) => p.card.suit === ledSuit).map((p) => p.card);
  return ledCards.reduce((best, c) => (c.rank > best.rank ? c : best));
}

/** Seat currently on track to win the trick (highest `ledSuit` card played so far). */
function currentTrickLeaderSeat(trick: readonly { seat: SeatIndex; card: Card }[], ledSuit: Card["suit"]): SeatIndex {
  const ledPlays = trick.filter((p) => p.card.suit === ledSuit);
  return ledPlays.reduce((best, p) => (p.card.rank > best.card.rank ? p : best)).seat;
}

function chooseAvoidanceCard(engine: TrixEngine, seat: SeatIndex, game: TrixGameType, moves: readonly Card[]): Card {
  const snap = engine.snapshot();
  const trick = snap.currentTrick;
  const sorted = [...moves].sort((a, b) => a.rank - b.rank);

  if (trick.length === 0) {
    // Leading a penalty card ourselves is close to volunteering to win it
    // back: everyone else who can follow suit will duck under it if they
    // possibly can, so it's very likely to come straight back to us (e.g.
    // leading the King of Hearts only loses to the Ace - almost nobody will
    // choose to play that). Lead the lowest safe card instead, and only
    // touch a dangerous one if that's genuinely all we have left.
    const safe = sorted.filter((c) => !isDangerousFor(c, game));
    return safe[0] ?? sorted[0];
  }

  const ledSuit = trick[0].card.suit;
  // In partnership play, dumping a penalty card into a trick our partner is
  // about to take just costs our own team - so we treat that trick as "off
  // limits" for dangerous cards, same as if we were the one about to win it.
  const partnerSeat = ((seat + 2) % 4) as SeatIndex;
  const leaderIsPartner = snap.partnership && currentTrickLeaderSeat(trick, ledSuit) === partnerSeat;

  const sameSuit = sorted.filter((c) => c.suit === ledSuit);
  if (sameSuit.length > 0) {
    const best = bestOfLedSuit(engine, ledSuit);
    const losing = sameSuit.filter((c) => c.rank < best.rank);
    if (losing.length === 0) {
      // No card of ours can avoid winning this trick - don't compound it by
      // adding a penalty card of our own on top of whatever's already there.
      const safe = sameSuit.filter((c) => !isDangerousFor(c, game));
      return safe[0] ?? sameSuit[0];
    }
    if (leaderIsPartner) {
      // Our partner is about to take this trick - keep any penalty cards in
      // hand rather than hand them over, even if it costs us a bigger card.
      const safeLosing = losing.filter((c) => !isDangerousFor(c, game));
      return safeLosing.length > 0 ? safeLosing[safeLosing.length - 1] : losing[0];
    }
    // Opponent's trick (or solo play): safely bury the biggest losing card -
    // a dangerous one first, since giving it away here costs us nothing.
    return losing[losing.length - 1];
  }

  // Void of the led suit.
  if (leaderIsPartner) {
    const safe = sorted.filter((c) => !isDangerousFor(c, game));
    return safe.length > 0 ? safe[safe.length - 1] : sorted[0];
  }
  // Opponent's trick (or solo play): dump whatever's dangerous, else the highest card overall.
  const dangerous = sorted.filter((c) => isDangerousFor(c, game));
  const pool = dangerous.length > 0 ? dangerous : sorted;
  return pool[pool.length - 1];
}

function chooseTrexCard(engine: TrixEngine, moves: readonly Card[]): Card {
  const bounds = engine.snapshot().trexBounds;
  // Prefer extending an already-open suit over opening a new one (keeps
  // your other Jacks - and the information they'd reveal - in hand longer).
  const extensions = moves.filter((c) => bounds[c.suit] !== undefined);
  return (extensions.length > 0 ? extensions : moves)[0];
}

/**
 * Picks `seat`'s next action: a card to play, or `"pass"` when Trex leaves no
 * legal move (mandatory play otherwise - the caller should never see "pass"
 * outside Trex). Throws if it isn't their turn.
 */
export function botCardChoice(engine: TrixEngine, seat: SeatIndex, options: BotOptions): Card | "pass" {
  const rng = options.rng ?? Math.random;
  const moves = engine.legalMoves(seat);
  const game = engine.snapshot().currentGame;

  if (moves.length === 0) {
    if (game !== "trex") throw new Error("bot has no legal moves outside trex");
    return "pass";
  }
  if (moves.length === 1) return moves[0];
  if (makesAMistake(options.difficulty, rng)) return randomOf(moves, rng);

  return game === "trex" ? chooseTrexCard(engine, moves) : chooseAvoidanceCard(engine, seat, game as TrixGameType, moves);
}
