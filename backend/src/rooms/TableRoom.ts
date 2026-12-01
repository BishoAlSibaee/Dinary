import { Room, ServerError, type Client } from "colyseus";
import {
  BOT_DIFFICULTIES,
  CHAT_QUICK_KEY_MAX_LENGTH,
  CHAT_TEXT_MAX_LENGTH,
  CHAT_VOICE_MAX_BYTES,
  CHAT_VOICE_MAX_DURATION_MS,
  ClientMessage,
  GAME_IDS,
  PLAY_MODES,
  ServerMessage,
  cardId,
  parseCardId,
  type BalootBidMessage,
  type BalootDoublingMessage,
  type BalootView,
  type BotDifficulty,
  type ChatOutgoing,
  type GameEvent,
  type GameId,
  type PlayMode,
  type RtcSignalMessage,
  type SeatIndex,
  type TableOptions,
  type TablePhase,
  type TableView,
  type Tarneeb41View,
  type Tarneeb61TrumpMessage,
  type Tarneeb61View,
  type TrixGameType,
  type TrixView,
} from "@dinari/shared";
import { Seating } from "../table/Seating";
import { phoneAuth, type VerifiedPhoneUser } from "../firebase";
import { recordMatch, type MatchPlayerResult } from "../db";
import { BOT_NAMES } from "../bots/botNames";
import { botBid, botCardChoice } from "../bots/tarneeb41Bot";
import { botCardChoice as trixBotCardChoice, chooseTrixGame } from "../bots/trixBot";
import { chooseBalootBid, chooseBalootCard, chooseBalootDoublingCall } from "../bots/balootBot";
import { chooseTarneeb61Bid, chooseTarneeb61Card, chooseTarneeb61Trump } from "../bots/tarneeb61Bot";
import { Tarneeb41Engine } from "../games/tarneeb41/engine";
import { TrixEngine } from "../games/trix/engine";
import { BalootEngine } from "../games/baloot/engine";
import { Tarneeb61Engine } from "../games/tarneeb61/engine";

/** Seconds a dropped player keeps their seat before it is freed. */
const RECONNECT_GRACE_SECONDS = 20;
/** Pause before a bot acts, so bot moves feel like a real player thinking. */
const BOT_THINK_MS = 700;
/** Pause after a hand finishes before the next one is dealt, so scores are readable. */
const HAND_OVER_DELAY_MS = 3500;
/** Pause after a trick's 4th card before it's cleared, so everyone can see it. */
const TRICK_PAUSE_MS = 3000;
/** Random matchmaking: how long to wait for real players before filling empty seats with bots.
 *  Read lazily (not as a module-level constant) so tests can override it per room via the env var. */
function randomFillTimeoutMs(): number {
  return Number(process.env.RANDOM_FILL_TIMEOUT_MS ?? 20000);
}

const SEATS: SeatIndex[] = [0, 1, 2, 3];

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

/**
 * A 4-seat card table. Manages seats, bots and connections, and drives the
 * per-game rules engine (Tarneeb 41 first) once the table is full.
 *
 * No Colyseus schema state is used on purpose: hands are private, so each
 * client receives its own personalised view via messages instead of a
 * shared state object.
 */
export class TableRoom extends Room {
  private game!: GameId;
  private mode!: PlayMode;
  private partnership!: boolean;
  private botDifficulty!: BotDifficulty;
  private seating!: Seating;
  private phase: TablePhase = "waiting";
  private engine: Tarneeb41Engine | null = null;
  private trixEngine: TrixEngine | null = null;
  private balootEngine: BalootEngine | null = null;
  private tarneeb61Engine: Tarneeb61Engine | null = null;
  private randomFillTimer: { clear(): void } | null = null;

  onCreate(options: TableOptions = {}) {
    this.game = pick(options.game, GAME_IDS, "tarneeb41");
    this.mode = pick(options.mode, PLAY_MODES, "solo_bots");
    this.botDifficulty = pick(options.botDifficulty, BOT_DIFFICULTIES, "easy");
    // Partnership is optional only in solo mode (and only for the games that
    // support it); Baloot and Tarneeb 61 have no "no partnership" mode at all
    // (see their RULES.md), and every mode besides solo is always played in teams.
    this.partnership =
      this.game === "baloot" || this.game === "tarneeb61" ? true : this.mode === "solo_bots" ? options.partnership !== false : true;
    this.seating = new Seating(this.partnership);

    if (this.mode === "solo_bots") {
      // One human; the other three seats are bots. Never matchmake others into it.
      this.maxClients = 1;
      void this.setPrivate(true);
    } else {
      this.maxClients = 4;
    }

    if (this.mode === "random") this.scheduleRandomFillTimeout();

    void this.setMetadata({ game: this.game, mode: this.mode });

    this.onMessage(ClientMessage.RequestTable, (client) => this.sendView(client));
    this.onMessage(ClientMessage.PlaceBid, (client, message: number) => this.handleBid(client, message));
    this.onMessage(ClientMessage.PlayCard, (client, message: string) => {
      if (this.game === "trix") this.handleTrixPlayCard(client, message);
      else if (this.game === "baloot") this.handleBalootPlayCard(client, message);
      else if (this.game === "tarneeb61") this.handleTarneeb61PlayCard(client, message);
      else this.handlePlayCard(client, message);
    });
    this.onMessage(ClientMessage.ChooseGame, (client, message: string) => this.handleChooseGame(client, message));
    this.onMessage(ClientMessage.Pass, (client) => this.handleTrixPass(client));
    this.onMessage(ClientMessage.PlaceBalootBid, (client, message: BalootBidMessage) => this.handleBalootBid(client, message));
    this.onMessage(ClientMessage.PlaceBalootDoublingCall, (client, message: BalootDoublingMessage) =>
      this.handleBalootDoublingCall(client, message),
    );
    this.onMessage(ClientMessage.PlaceTarneeb61Bid, (client, message: number | "pass") => this.handleTarneeb61Bid(client, message));
    this.onMessage(ClientMessage.NameTarneeb61Trump, (client, message: Tarneeb61TrumpMessage) =>
      this.handleTarneeb61NameTrump(client, message),
    );
    this.onMessage(ClientMessage.SendChat, (client, message: ChatOutgoing) => this.handleChat(client, message));
    this.onMessage(ClientMessage.RtcSignal, (client, message: RtcSignalMessage) => this.handleRtcSignal(client, message));
    this.onMessage("*", (client, type) => {
      client.send(ServerMessage.Error, { code: `unknown_message:${String(type)}` });
    });
  }

  /**
   * Runs before onJoin for every client. Solo-vs-bots stays guest/no-login
   * forever (it's just you and bots); every other mode requires a verified
   * Firebase phone-auth ID token - a firm product decision, not a default.
   */
  async onAuth(_client: Client, options: TableOptions = {}) {
    if (this.mode === "solo_bots") return true;
    if (typeof options.idToken !== "string" || !options.idToken) {
      throw new ServerError(401, "auth_required");
    }
    try {
      return await phoneAuth.verifyIdToken(options.idToken);
    } catch {
      throw new ServerError(401, "auth_required");
    }
  }

  onJoin(client: Client, options: TableOptions = {}) {
    const name = typeof options.name === "string" && options.name.trim()
      ? options.name.trim().slice(0, 24)
      : `لاعب ${this.seating.humanCount() + 1}`;

    // client.auth is whatever onAuth() returned: `true` for solo-vs-bots
    // (no account), a VerifiedPhoneUser for every other mode.
    const auth = client.auth as VerifiedPhoneUser | true | undefined;
    const uid = auth && auth !== true ? auth.uid : null;
    const seat = this.seating.seatHuman(client.sessionId, name, uid);
    if (seat === null) throw new Error("table_full");
    this.broadcastEvent({ key: "event.player_joined", seat, params: { name } });

    if (this.mode === "solo_bots") {
      for (const botSeat of this.seating.fillWithBots(this.botDifficulty, BOT_NAMES)) {
        this.broadcastEvent({
          key: "event.bot_joined",
          seat: botSeat,
          params: { name: this.seating.nameAt(botSeat) ?? "" },
        });
      }
    }

    this.updatePhase();
    this.broadcastViews();
    this.startGameIfReady();
  }

  async onDrop(client: Client) {
    this.seating.setConnected(client.sessionId, false);
    this.broadcastViews();
    try {
      await this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
    } catch {
      // Grace period expired: onLeave frees the seat.
    }
  }

  onReconnect(client: Client) {
    this.seating.setConnected(client.sessionId, true);
    this.broadcastViews();
    if (this.game === "trix") this.sendTrixState(client);
    else if (this.game === "baloot") this.sendBalootState(client);
    else if (this.game === "tarneeb61") this.sendTarneeb61State(client);
    else this.sendHand(client);
  }

  onLeave(client: Client) {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null) return;
    const name = this.seating.nameAt(seat) ?? "";
    this.seating.removeHuman(client.sessionId);
    this.broadcastEvent({ key: "event.player_left", seat, params: { name } });
    this.broadcastRtcBye(seat);
    this.updatePhase();
    this.broadcastViews();
  }

  private updatePhase() {
    const next: TablePhase = this.seating.isFull() ? "ready" : "waiting";
    if (next === this.phase) return;
    this.phase = next;
    if (next === "ready") {
      this.randomFillTimer?.clear();
      this.broadcastEvent({ key: "event.table_ready" });
    }
  }

  /** Random matchmaking: give real players a window to join before filling the rest with bots. */
  private scheduleRandomFillTimeout(): void {
    this.randomFillTimer = this.clock.setTimeout(() => {
      if (this.seating.isFull()) return; // real players already filled it
      for (const botSeat of this.seating.fillWithBots(this.botDifficulty, BOT_NAMES)) {
        this.broadcastEvent({
          key: "event.bot_joined",
          seat: botSeat,
          params: { name: this.seating.nameAt(botSeat) ?? "" },
        });
      }
      this.updatePhase();
      this.broadcastViews();
      this.startGameIfReady();
    }, randomFillTimeoutMs());
  }

  // --- Table view (seats, connection state) -------------------------------

  private viewFor(client: Client): TableView | null {
    const mySeat = this.seating.seatOf(client.sessionId);
    if (mySeat === null) return null;
    return {
      roomId: this.roomId,
      game: this.game,
      mode: this.mode,
      partnership: this.partnership,
      phase: this.phase,
      mySeat,
      seats: this.seating.views(),
    };
  }

  private sendView(client: Client) {
    const view = this.viewFor(client);
    if (view) client.send(ServerMessage.Table, view);
  }

  private broadcastViews() {
    for (const client of this.clients) this.sendView(client);
  }

  private broadcastEvent(event: GameEvent) {
    this.broadcast(ServerMessage.Event, event);
  }

  // --- Chat -----------------------------------------------------------------

  private handleChat(client: Client, message: ChatOutgoing): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !message || typeof message !== "object") return;

    if (message.kind === "voice") {
      this.handleVoiceChat(seat, message);
      return;
    }

    let body: string;
    if (message.kind === "text") {
      body = typeof message.text === "string" ? message.text.trim().slice(0, CHAT_TEXT_MAX_LENGTH) : "";
    } else if (message.kind === "quick") {
      body = typeof message.key === "string" ? message.key.slice(0, CHAT_QUICK_KEY_MAX_LENGTH) : "";
    } else {
      return;
    }
    if (!body) return;

    this.broadcast(ServerMessage.Chat, {
      seat,
      name: this.seating.nameAt(seat) ?? "",
      kind: message.kind,
      body,
      ts: Date.now(),
    });
  }

  /**
   * Voice notes are broadcast exactly like text/quick chat - never persisted,
   * not tied to accounts - just a bigger payload. Rejected outright (not
   * clamped) if a modified client sends one over the size/duration caps,
   * since there's no sensible way to "trim" an already-encoded audio clip server-side.
   */
  private handleVoiceChat(seat: SeatIndex, message: Extract<ChatOutgoing, { kind: "voice" }>): void {
    const audio = message.audio;
    const durationMs = message.durationMs;
    if (!(audio instanceof Uint8Array) || audio.length === 0 || audio.length > CHAT_VOICE_MAX_BYTES) return;
    if (typeof durationMs !== "number" || durationMs <= 0 || durationMs > CHAT_VOICE_MAX_DURATION_MS) return;

    this.broadcast(ServerMessage.Chat, {
      seat,
      name: this.seating.nameAt(seat) ?? "",
      kind: "voice",
      body: "",
      audio,
      durationMs,
      ts: Date.now(),
    });
  }

  // --- Live voice chat signaling ---------------------------------------------

  /**
   * Pure relay: the server never looks inside `message.data` (opaque SDP/ICE
   * payload - see shared/src/webrtc.ts), it only forwards it from the
   * sender's seat to the named target seat's client. Silently drops anything
   * aimed at an empty seat, a bot (bots have no audio) or a stale/departed
   * target - the sender's own peer connection will then just time out, same
   * as if the packet had been lost on the wire.
   */
  private handleRtcSignal(client: Client, message: RtcSignalMessage): void {
    const from = this.seating.seatOf(client.sessionId);
    if (from === null || !message || typeof message.to !== "number") return;
    const to = message.to as SeatIndex;
    if (to === from || this.seating.isBot(to)) return;

    const target = this.clientAtSeat(to);
    target?.send(ServerMessage.RtcSignal, { from, data: message.data });
  }

  private clientAtSeat(seat: SeatIndex): Client | undefined {
    return [...this.clients].find((c) => this.seating.seatOf(c.sessionId) === seat);
  }

  /** Lets every other human seat know `seat` is gone for good, so their voice chat can tear down that peer connection right away instead of waiting on an ICE timeout. */
  private broadcastRtcBye(seat: SeatIndex): void {
    for (const client of this.clients) {
      if (this.seating.seatOf(client.sessionId) !== null) client.send(ServerMessage.RtcSignal, { from: seat, data: { kind: "bye" } });
    }
  }

  // --- Tarneeb 41 game loop -------------------------------------------------

  private startGameIfReady(): void {
    if (this.engine || this.trixEngine || this.balootEngine || this.tarneeb61Engine || !this.seating.isFull()) return;
    if (this.game === "tarneeb41") {
      this.engine = new Tarneeb41Engine({ dealer: 0 });
      this.afterEngineChange();
    } else if (this.game === "trix") {
      this.trixEngine = new TrixEngine({ partnership: this.partnership });
      this.afterTrixChange();
    } else if (this.game === "baloot") {
      this.balootEngine = new BalootEngine({ dealer: 0 });
      this.afterBalootChange();
    } else if (this.game === "tarneeb61") {
      this.tarneeb61Engine = new Tarneeb61Engine({ dealer: 0 });
      this.afterTarneeb61Change();
    }
  }

  private handleBid(client: Client, value: number): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.engine) return;
    try {
      this.engine.placeBid(seat, value);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.broadcastEvent({
      key: "event.bid_placed",
      seat,
      params: { name: this.seating.nameAt(seat) ?? "", value },
    });
    this.afterEngineChange();
  }

  private handlePlayCard(client: Client, playedCardId: string): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.engine) return;
    try {
      this.engine.playCard(seat, playedCardId);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.afterEngineChange();
  }

  /** Common post-move bookkeeping: broadcast state, then advance the game (bot turn, next hand, or match end). */
  private afterEngineChange(): void {
    if (!this.engine) return;
    this.broadcastHands();

    const snap = this.engine.snapshot();
    if (snap.phase === "match_over") {
      this.broadcastEvent({ key: "event.match_won", params: { team: (snap.winner ?? 0) + 1 } });
      // Tarneeb 41 is always played in fixed partnerships (seats 0+2 vs 1+3;
      // see checkWin in games/tarneeb41/scoring.ts) - a team is never null here.
      this.finishMatch(snap.scores, (seat) => (seat % 2 === snap.winner ? "win" : "lose"));
      return;
    }
    if (snap.phase === "hand_over") {
      this.clock.setTimeout(() => {
        this.engine?.startNextHand();
        this.afterEngineChange();
      }, HAND_OVER_DELAY_MS);
      return;
    }
    if (snap.phase === "playing" && snap.currentTrick.length === 4) {
      // The trick is fully resolved but held open by the engine so everyone
      // can see all 4 cards before they're cleared from the table.
      this.clock.setTimeout(() => {
        this.engine?.advanceAfterTrick();
        this.afterEngineChange();
      }, TRICK_PAUSE_MS);
      return;
    }
    this.maybeRunBotTurn();
  }

  /**
   * Persists the finished match and awards coins (see recordMatch in
   * db.ts) - shared by both games' match_over handling. `resultForSeat`
   * captures each engine's own notion of who won, since Tarneeb 41 (always
   * team-based) and Trix (partnership or free-for-all, with real ties) shape
   * that differently.
   */
  private finishMatch(scores: Record<SeatIndex, number>, resultForSeat: (seat: SeatIndex) => "win" | "lose" | "tie"): void {
    const players: MatchPlayerResult[] = SEATS.map((seat) => ({
      seat,
      uid: this.seating.uidAt(seat),
      name: this.seating.nameAt(seat) ?? "",
      isBot: this.seating.isBot(seat),
      score: scores[seat],
      result: resultForSeat(seat),
    }));
    recordMatch({ game: this.game, mode: this.mode, partnership: this.partnership, players });
  }

  private maybeRunBotTurn(): void {
    if (!this.engine) return;
    const snap = this.engine.snapshot();
    const seat = snap.phase === "bidding" ? snap.nextToBid : snap.phase === "playing" ? snap.turnToPlay : null;
    if (seat === null || !this.seating.isBot(seat)) return;
    this.clock.setTimeout(() => this.runBotTurn(seat), BOT_THINK_MS);
  }

  private runBotTurn(seat: SeatIndex): void {
    if (!this.engine) return;
    const snap = this.engine.snapshot();

    if (snap.phase === "bidding" && snap.nextToBid === seat) {
      const bid = botBid(snap.hands[seat], snap.trump!, { difficulty: this.botDifficulty });
      this.engine.placeBid(seat, bid);
      this.broadcastEvent({
        key: "event.bid_placed",
        seat,
        params: { name: this.seating.nameAt(seat) ?? "", value: bid },
      });
    } else if (snap.phase === "playing" && snap.turnToPlay === seat) {
      const card = botCardChoice(this.engine, seat, { difficulty: this.botDifficulty });
      this.engine.playCard(seat, cardId(card));
    } else {
      return; // Stale timeout (e.g. a redeal happened): nothing to do.
    }
    this.afterEngineChange();
  }

  private handViewFor(seat: SeatIndex): Tarneeb41View | null {
    if (!this.engine) return null;
    const snap = this.engine.snapshot();
    return {
      phase: snap.phase,
      dealer: snap.dealer,
      trump: snap.trump,
      revealedCard: snap.revealedCard,
      biddingOrder: snap.biddingOrder,
      nextToBid: snap.nextToBid,
      turnToPlay: snap.turnToPlay,
      currentTrick: snap.currentTrick,
      seats: SEATS.map((s) => ({
        seat: s,
        bid: snap.bids[s] ?? null,
        tricksWon: snap.tricksWon[s],
        score: snap.scores[s],
      })),
      winThreshold: snap.winThreshold,
      winner: snap.winner,
      mySeat: seat,
      myHand: snap.hands[seat],
      myLegalMoves: this.engine.legalMoves(seat),
    };
  }

  private sendHand(client: Client): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null) return;
    const view = this.handViewFor(seat);
    if (view) client.send(ServerMessage.Hand, view);
  }

  private broadcastHands(): void {
    for (const client of this.clients) this.sendHand(client);
  }

  // --- Trix game loop ---------------------------------------------------

  private handleChooseGame(client: Client, game: string): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.trixEngine) return;
    try {
      this.trixEngine.chooseGame(seat, game as TrixGameType);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.broadcastEvent({ key: "event.game_chosen", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    this.afterTrixChange();
  }

  private handleTrixPlayCard(client: Client, playedCardId: string): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.trixEngine) return;
    try {
      this.trixEngine.playCard(seat, playedCardId);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.announceIfKingOfHearts(seat, playedCardId);
    this.afterTrixChange();
  }

  private handleTrixPass(client: Client): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.trixEngine) return;
    try {
      this.trixEngine.pass(seat);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.afterTrixChange();
  }

  private announceIfKingOfHearts(seat: SeatIndex, playedCardId: string): void {
    const card = parseCardId(playedCardId);
    if (card && card.suit === "hearts" && card.rank === 13) {
      this.broadcastEvent({ key: "event.play_king_of_hearts", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    }
  }

  /** Common post-move bookkeeping: broadcast state, then advance the game (bot turn, next hand, or match end). */
  private afterTrixChange(): void {
    if (!this.trixEngine) return;
    this.broadcastTrixStates();

    const snap = this.trixEngine.snapshot();
    if (snap.phase === "match_over") {
      // Partnership mode: announce which team won (both winner seats share
      // it). Solo mode has no single "team" to name - the client's own
      // match-over banner already shows the right outcome (winner or tie)
      // straight from state, so there's nothing generic to broadcast here.
      if (snap.partnership && snap.winner) {
        this.broadcastEvent({ key: "event.match_won", params: { team: (snap.winner[0] % 2) + 1 } });
      }
      // winner === null is a genuine tie (see computeWinner in games/trix/engine.ts).
      const winner = snap.winner;
      this.finishMatch(snap.scores, (seat) => (winner === null ? "tie" : winner.includes(seat) ? "win" : "lose"));
      return;
    }
    if (snap.phase === "hand_over") {
      this.clock.setTimeout(() => {
        this.trixEngine?.continueToNextHand();
        this.afterTrixChange();
      }, HAND_OVER_DELAY_MS);
      return;
    }
    if (snap.phase === "playing" && snap.currentGame !== "trex" && snap.currentTrick.length === 4) {
      // The trick is fully resolved but held open by the engine so everyone
      // can see all 4 cards before they're cleared from the table.
      this.clock.setTimeout(() => {
        this.trixEngine?.advanceAfterTrick();
        this.afterTrixChange();
      }, TRICK_PAUSE_MS);
      return;
    }
    this.maybeRunTrixBotTurn();
  }

  private maybeRunTrixBotTurn(): void {
    if (!this.trixEngine) return;
    const snap = this.trixEngine.snapshot();
    const seat = snap.phase === "choosing" ? snap.currentChooser : snap.phase === "playing" ? snap.turnToPlay : null;
    if (seat === null || !this.seating.isBot(seat)) return;
    this.clock.setTimeout(() => this.runTrixBotTurn(seat), BOT_THINK_MS);
  }

  private runTrixBotTurn(seat: SeatIndex): void {
    if (!this.trixEngine) return;
    const snap = this.trixEngine.snapshot();

    if (snap.phase === "choosing" && snap.currentChooser === seat) {
      const game = chooseTrixGame(snap.hands[seat], snap.remainingGames, { difficulty: this.botDifficulty });
      this.trixEngine.chooseGame(seat, game);
      this.broadcastEvent({ key: "event.game_chosen", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    } else if (snap.phase === "playing" && snap.turnToPlay === seat) {
      const choice = trixBotCardChoice(this.trixEngine, seat, { difficulty: this.botDifficulty });
      if (choice === "pass") {
        this.trixEngine.pass(seat);
      } else {
        this.trixEngine.playCard(seat, cardId(choice));
        this.announceIfKingOfHearts(seat, cardId(choice));
      }
    } else {
      return; // Stale timeout (e.g. state moved on already): nothing to do.
    }
    this.afterTrixChange();
  }

  private trixViewFor(seat: SeatIndex): TrixView | null {
    if (!this.trixEngine) return null;
    const snap = this.trixEngine.snapshot();
    return {
      phase: snap.phase,
      currentChooser: snap.currentChooser,
      remainingGames: snap.remainingGames,
      currentGame: snap.currentGame,
      turnToPlay: snap.turnToPlay,
      currentTrick: snap.currentTrick,
      trexBounds: snap.trexBounds,
      trexFinishOrder: snap.trexFinishOrder,
      blocksCompleted: snap.blocksCompleted,
      partnership: snap.partnership,
      scores: snap.scores,
      winner: snap.winner,
      mySeat: seat,
      myHand: snap.hands[seat],
      myLegalMoves: this.trixEngine.legalMoves(seat),
    };
  }

  private sendTrixState(client: Client): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null) return;
    const view = this.trixViewFor(seat);
    if (view) client.send(ServerMessage.TrixState, view);
  }

  private broadcastTrixStates(): void {
    for (const client of this.clients) this.sendTrixState(client);
  }

  // --- Baloot game loop ---------------------------------------------------

  private handleBalootBid(client: Client, message: BalootBidMessage): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.balootEngine || !message) return;
    try {
      this.balootEngine.placeBid(seat, message.call, message.suit);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.broadcastEvent({ key: "event.baloot_bid_placed", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    this.afterBalootChange();
  }

  private handleBalootDoublingCall(client: Client, message: BalootDoublingMessage): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.balootEngine || !message) return;
    try {
      this.balootEngine.placeDoublingCall(seat, message.call, message.locked);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.broadcastEvent({ key: "event.baloot_doubling_call", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    this.afterBalootChange();
  }

  private handleBalootPlayCard(client: Client, playedCardId: string): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.balootEngine) return;
    try {
      this.balootEngine.playCard(seat, playedCardId);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.afterBalootChange();
  }

  /** Common post-move bookkeeping: broadcast state, then advance the game (bot turn, next deal, or match end). */
  private afterBalootChange(): void {
    if (!this.balootEngine) return;
    this.broadcastBalootStates();

    const snap = this.balootEngine.snapshot();
    if (snap.phase === "match_over") {
      this.broadcastEvent({ key: "event.match_won", params: { team: (snap.matchWinner ?? 0) + 1 } });
      // Baloot is always played in fixed partnerships (seats 0+2 vs 1+3) with
      // a team-level score only (no individual per-seat score exists) - both
      // seats of a team legitimately share the same score for match history.
      const perSeatScores: Record<SeatIndex, number> = {
        0: snap.scores[0],
        1: snap.scores[1],
        2: snap.scores[0],
        3: snap.scores[1],
      };
      this.finishMatch(perSeatScores, (seat) => (seat % 2 === snap.matchWinner ? "win" : "lose"));
      return;
    }
    if (snap.phase === "hand_over") {
      this.clock.setTimeout(() => {
        this.balootEngine?.startNextHand();
        this.afterBalootChange();
      }, HAND_OVER_DELAY_MS);
      return;
    }
    if (snap.phase === "playing" && snap.currentTrick.length === 4) {
      // The trick is fully resolved but held open by the engine so everyone
      // can see all 4 cards before they're cleared from the table.
      this.clock.setTimeout(() => {
        this.balootEngine?.advanceAfterTrick();
        this.afterBalootChange();
      }, TRICK_PAUSE_MS);
      return;
    }
    this.maybeRunBalootBotTurn();
  }

  private maybeRunBalootBotTurn(): void {
    if (!this.balootEngine) return;
    const snap = this.balootEngine.snapshot();
    let seat: SeatIndex | null = null;
    if (snap.phase === "bidding") seat = snap.nextToBid;
    else if (snap.phase === "playing") seat = snap.turnToPlay;
    else if (snap.phase === "doubling" && snap.doublingTurn !== null) {
      seat = SEATS.find((s) => s % 2 === snap.doublingTurn && this.seating.isBot(s)) ?? null;
    }
    if (seat === null || !this.seating.isBot(seat)) return;
    this.clock.setTimeout(() => this.runBalootBotTurn(seat as SeatIndex), BOT_THINK_MS);
  }

  private runBalootBotTurn(seat: SeatIndex): void {
    if (!this.balootEngine) return;
    const snap = this.balootEngine.snapshot();

    if (snap.phase === "bidding" && snap.nextToBid === seat) {
      const legalCalls = this.balootEngine.legalCalls(seat);
      const choice = chooseBalootBid(snap.hands[seat], legalCalls, snap.exposedCard!.suit, snap.biddingRound, {
        difficulty: this.botDifficulty,
      });
      this.balootEngine.placeBid(seat, choice.call, choice.suit);
      this.broadcastEvent({ key: "event.baloot_bid_placed", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    } else if (snap.phase === "doubling" && snap.doublingTurn === seat % 2) {
      const choice = chooseBalootDoublingCall(this.balootEngine, seat, { difficulty: this.botDifficulty });
      this.balootEngine.placeDoublingCall(seat, choice.call, choice.locked);
      this.broadcastEvent({ key: "event.baloot_doubling_call", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    } else if (snap.phase === "playing" && snap.turnToPlay === seat) {
      const card = chooseBalootCard(this.balootEngine, seat, { difficulty: this.botDifficulty });
      this.balootEngine.playCard(seat, cardId(card));
    } else {
      return; // Stale timeout (e.g. a redeal happened): nothing to do.
    }
    this.afterBalootChange();
  }

  private balootViewFor(seat: SeatIndex): BalootView | null {
    if (!this.balootEngine) return null;
    const snap = this.balootEngine.snapshot();
    return {
      phase: snap.phase,
      dealer: snap.dealer,
      biddingRound: snap.biddingRound,
      biddingOrder: snap.biddingOrder,
      nextToBid: snap.nextToBid,
      calls: snap.calls,
      contract: snap.contract,
      wasAshkal: snap.wasAshkal,
      trumpSuit: snap.trumpSuit,
      buyerSeat: snap.buyerSeat,
      exposedCardRecipient: snap.exposedCardRecipient,
      exposedCard: snap.exposedCard,
      multiplier: snap.multiplier,
      isGahwa: snap.isGahwa,
      isLocked: snap.isLocked,
      doublingTurn: snap.doublingTurn,
      currentTrick: snap.currentTrick,
      turnToPlay: snap.turnToPlay,
      tricksWonBySeat: snap.tricksWonBySeat,
      teamCardPoints: snap.teamCardPoints,
      scores: snap.scores,
      matchWinner: snap.matchWinner,
      lastDealResult: snap.lastDealResult,
      mySeat: seat,
      myHand: snap.hands[seat],
      myLegalMoves: this.balootEngine.legalMoves(seat),
      myLegalCalls: this.balootEngine.legalCalls(seat),
      myLegalDoublingCalls: snap.doublingTurn === seat % 2 ? snap.legalDoublingCalls : [],
    };
  }

  private sendBalootState(client: Client): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null) return;
    const view = this.balootViewFor(seat);
    if (view) client.send(ServerMessage.BalootState, view);
  }

  private broadcastBalootStates(): void {
    for (const client of this.clients) this.sendBalootState(client);
  }

  // --- Tarneeb 61 game loop -------------------------------------------------

  private handleTarneeb61Bid(client: Client, bid: number | "pass"): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.tarneeb61Engine) return;
    try {
      this.tarneeb61Engine.placeBid(seat, bid);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.broadcastEvent({ key: "event.tarneeb61_bid_placed", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    this.afterTarneeb61Change();
  }

  private handleTarneeb61NameTrump(client: Client, message: Tarneeb61TrumpMessage): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.tarneeb61Engine || !message) return;
    try {
      this.tarneeb61Engine.nameTrump(seat, message.suit);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.broadcastEvent({ key: "event.tarneeb61_trump_named", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    this.afterTarneeb61Change();
  }

  private handleTarneeb61PlayCard(client: Client, playedCardId: string): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null || !this.tarneeb61Engine) return;
    try {
      this.tarneeb61Engine.playCard(seat, playedCardId);
    } catch (err) {
      client.send(ServerMessage.Error, { code: (err as Error).message });
      return;
    }
    this.afterTarneeb61Change();
  }

  /** Common post-move bookkeeping: broadcast state, then advance the game (bot turn, next deal, or match end). */
  private afterTarneeb61Change(): void {
    if (!this.tarneeb61Engine) return;
    this.broadcastTarneeb61States();

    const snap = this.tarneeb61Engine.snapshot();
    if (snap.phase === "match_over") {
      this.broadcastEvent({ key: "event.match_won", params: { team: (snap.matchWinner ?? 0) + 1 } });
      // Tarneeb 61 is always played in fixed partnerships (seats 0+2 vs 1+3)
      // with a team-level score only (no individual per-seat score exists) -
      // both seats of a team legitimately share the same score for match history.
      const perSeatScores: Record<SeatIndex, number> = {
        0: snap.scores[0],
        1: snap.scores[1],
        2: snap.scores[0],
        3: snap.scores[1],
      };
      this.finishMatch(perSeatScores, (seat) => (seat % 2 === snap.matchWinner ? "win" : "lose"));
      return;
    }
    if (snap.phase === "hand_over") {
      this.clock.setTimeout(() => {
        this.tarneeb61Engine?.startNextHand();
        this.afterTarneeb61Change();
      }, HAND_OVER_DELAY_MS);
      return;
    }
    if (snap.phase === "playing" && snap.currentTrick.length === 4) {
      // The trick is fully resolved but held open by the engine so everyone
      // can see all 4 cards before they're cleared from the table.
      this.clock.setTimeout(() => {
        this.tarneeb61Engine?.advanceAfterTrick();
        this.afterTarneeb61Change();
      }, TRICK_PAUSE_MS);
      return;
    }
    this.maybeRunTarneeb61BotTurn();
  }

  private maybeRunTarneeb61BotTurn(): void {
    if (!this.tarneeb61Engine) return;
    const snap = this.tarneeb61Engine.snapshot();
    const seat =
      snap.phase === "bidding"
        ? snap.nextToBid
        : snap.phase === "naming_trump"
          ? snap.bidderSeat
          : snap.phase === "playing"
            ? snap.turnToPlay
            : null;
    if (seat === null || !this.seating.isBot(seat)) return;
    this.clock.setTimeout(() => this.runTarneeb61BotTurn(seat), BOT_THINK_MS);
  }

  private runTarneeb61BotTurn(seat: SeatIndex): void {
    if (!this.tarneeb61Engine) return;
    const snap = this.tarneeb61Engine.snapshot();

    if (snap.phase === "bidding" && snap.nextToBid === seat) {
      const bid = chooseTarneeb61Bid(snap.hands[seat], snap.highestBid, { difficulty: this.botDifficulty });
      this.tarneeb61Engine.placeBid(seat, bid);
      this.broadcastEvent({ key: "event.tarneeb61_bid_placed", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    } else if (snap.phase === "naming_trump" && snap.bidderSeat === seat) {
      const suit = chooseTarneeb61Trump(snap.hands[seat]);
      this.tarneeb61Engine.nameTrump(seat, suit);
      this.broadcastEvent({ key: "event.tarneeb61_trump_named", seat, params: { name: this.seating.nameAt(seat) ?? "" } });
    } else if (snap.phase === "playing" && snap.turnToPlay === seat) {
      const card = chooseTarneeb61Card(this.tarneeb61Engine, seat, { difficulty: this.botDifficulty });
      this.tarneeb61Engine.playCard(seat, cardId(card));
    } else {
      return; // Stale timeout (e.g. a redeal happened): nothing to do.
    }
    this.afterTarneeb61Change();
  }

  private tarneeb61ViewFor(seat: SeatIndex): Tarneeb61View | null {
    if (!this.tarneeb61Engine) return null;
    const snap = this.tarneeb61Engine.snapshot();
    return {
      phase: snap.phase,
      dealer: snap.dealer,
      biddingOrder: snap.biddingOrder,
      passed: snap.passed,
      highestBid: snap.highestBid,
      highestBidder: snap.highestBidder,
      nextToBid: snap.nextToBid,
      bidderSeat: snap.bidderSeat,
      contract: snap.contract,
      trumpSuit: snap.trump,
      currentTrick: snap.currentTrick,
      turnToPlay: snap.turnToPlay,
      tricksWonBySeat: snap.tricksWonBySeat,
      scores: snap.scores,
      matchWinner: snap.matchWinner,
      lastDealResult: snap.lastDealResult,
      mySeat: seat,
      myHand: snap.hands[seat],
      myLegalMoves: this.tarneeb61Engine.legalMoves(seat),
      myTurnToBid: snap.nextToBid === seat,
      myTurnToNameTrump: snap.phase === "naming_trump" && snap.bidderSeat === seat,
    };
  }

  private sendTarneeb61State(client: Client): void {
    const seat = this.seating.seatOf(client.sessionId);
    if (seat === null) return;
    const view = this.tarneeb61ViewFor(seat);
    if (view) client.send(ServerMessage.Tarneeb61State, view);
  }

  private broadcastTarneeb61States(): void {
    for (const client of this.clients) this.sendTarneeb61State(client);
  }
}
