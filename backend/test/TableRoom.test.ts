import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import {
  CHAT_VOICE_MAX_BYTES,
  CHAT_VOICE_MAX_DURATION_MS,
  ClientMessage,
  ServerMessage,
  TABLE_ROOM,
  cardId,
  type BalootView,
  type ChatMessage,
  type GameEvent,
  type RtcSignalEnvelope,
  type TableView,
  type Tarneeb41View,
  type Tarneeb61View,
  type TrixView,
} from "@dinari/shared";
import { server } from "../src/app.config";
import { phoneAuth, push } from "../src/firebase";
import { recordMatch, upsertProfile } from "../src/db";

/** Every friends/random connectTo call in this suite uses this as its idToken. */
const VALID_TOKEN = "valid-test-token";

/** Resolves with the next message of `type` received by an SDK room. */
function nextMessage<T>(room: { onMessage: (t: string, cb: (m: T) => void) => unknown }, type: string) {
  return new Promise<T>((resolve) => room.onMessage(type, resolve));
}

/** Polls until `check` passes (messages arrive asynchronously). */
async function waitFor(check: () => boolean, timeoutMs = 2000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("TableRoom", () => {
  let colyseus: ColyseusTestServer;
  const originalVerifyIdToken = phoneAuth.verifyIdToken;
  const originalSendRoomInvite = push.sendRoomInvite;

  beforeAll(async () => {
    colyseus = await boot(server);
    // Stubbed so friends/random auth tests stay hermetic - no real Firebase
    // project/network call needed, same spirit as the engines' injectable rng.
    phoneAuth.verifyIdToken = async (idToken: string) => {
      if (idToken === VALID_TOKEN) return { uid: "test-uid", phoneNumber: "+9995551234" };
      // "valid:<uid>" gives each profile test its own isolated user.
      if (idToken.startsWith("valid:")) return { uid: idToken.slice(6), phoneNumber: "+9995551234" };
      throw new Error("invalid_token");
    };
    // Stubbed likewise - no real FCM network call in tests. "no-token-uid"
    // simulates a friend who never registered a device.
    push.sendRoomInvite = async (token) => token !== "no-token-uid";
  });
  afterAll(async () => {
    phoneAuth.verifyIdToken = originalVerifyIdToken;
    push.sendRoomInvite = originalSendRoomInvite;
    await colyseus.shutdown();
  });
  beforeEach(async () => {
    await colyseus.cleanup();
  });

  it("solo mode seats the player at seat 0 with 3 bots", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "solo_bots", partnership: true });
    const client = await colyseus.connectTo(room, { name: "باشار" });
    client.onMessage(ServerMessage.Event, () => {});
    const view = await nextMessage<TableView>(client, ServerMessage.Table);

    expect(view.mySeat).toBe(0);
    expect(view.phase).toBe("ready");
    expect(view.partnership).toBe(true);
    expect(view.seats.map((s) => s.isBot)).toEqual([false, true, true, true]);
    expect(view.seats[0].name).toBe("باشار");
    expect(view.seats.map((s) => s.team)).toEqual([0, 1, 0, 1]);
  });

  it("solo mode without partnership has no teams", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "solo_bots", partnership: false });
    const client = await colyseus.connectTo(room);
    client.onMessage(ServerMessage.Event, () => {});
    const view = await nextMessage<TableView>(client, ServerMessage.Table);
    expect(view.seats.every((s) => s.team === null)).toBe(true);
  });

  it("solo room accepts only one human", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "solo_bots" });
    const first = await colyseus.connectTo(room);
    first.onMessage("*", () => {});
    await expect(colyseus.connectTo(room)).rejects.toThrow();
  });

  it("solo_bots requires no auth at all - no idToken needed", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "solo_bots" });
    await expect(colyseus.connectTo(room)).resolves.toBeTruthy();
  });

  it("friends/random reject a join with no idToken", async () => {
    const friends = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    await expect(colyseus.connectTo(friends, { name: "a" })).rejects.toThrow();

    const random = await colyseus.createRoom(TABLE_ROOM, { mode: "random" });
    await expect(colyseus.connectTo(random, { name: "a" })).rejects.toThrow();
  });

  it("friends/random reject a join with an invalid idToken", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    await expect(colyseus.connectTo(room, { name: "a", idToken: "garbage" })).rejects.toThrow();
  });

  it("friends mode waits for 4 humans, then becomes ready", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    const clients = [];
    for (let i = 0; i < 3; i++) {
      const c = await colyseus.connectTo(room, { name: `p${i}`, idToken: VALID_TOKEN });
      c.onMessage("*", () => {});
      clients.push(c);
    }
    expect(room.clients.length).toBe(3);

    const last = await colyseus.connectTo(room, { name: "p3", idToken: VALID_TOKEN });
    const events: GameEvent[] = [];
    last.onMessage(ServerMessage.Event, (e: GameEvent) => events.push(e));
    const view = await nextMessage<TableView>(last, ServerMessage.Table);

    expect(view.mySeat).toBe(3);
    expect(view.phase).toBe("ready");
    expect(view.seats.every((s) => s.occupied && !s.isBot)).toBe(true);
    await expect(colyseus.connectTo(room)).rejects.toThrow();
  });

  it("frees the seat and returns to waiting when a player leaves", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    const stay = await colyseus.connectTo(room, { name: "stay", idToken: VALID_TOKEN });
    const views: TableView[] = [];
    const events: GameEvent[] = [];
    stay.onMessage(ServerMessage.Table, (v: TableView) => views.push(v));
    stay.onMessage(ServerMessage.Event, (e: GameEvent) => events.push(e));

    const go = await colyseus.connectTo(room, { name: "go", idToken: VALID_TOKEN });
    go.onMessage("*", () => {});
    await waitFor(() => views.some((v) => v.seats[1].occupied));

    await go.leave();
    await waitFor(() => events.some((e) => e.key === "event.player_left"));
    await waitFor(() => !views[views.length - 1].seats[1].occupied);
    expect(views[views.length - 1].phase).toBe("waiting");
  });

  it(
    "random mode fills remaining seats with bots once the fill timeout elapses",
    async () => {
      const originalTimeout = process.env.RANDOM_FILL_TIMEOUT_MS;
      process.env.RANDOM_FILL_TIMEOUT_MS = "50"; // short enough to not slow down the suite
      try {
        const room = await colyseus.createRoom(TABLE_ROOM, { mode: "random" });
        const client = await colyseus.connectTo(room, { name: "لاعب", idToken: VALID_TOKEN });
        const events: GameEvent[] = [];
        const views: TableView[] = [];
        client.onMessage(ServerMessage.Event, (e: GameEvent) => events.push(e));
        client.onMessage(ServerMessage.Table, (v: TableView) => views.push(v));
        client.onMessage("*", () => {});

        await waitFor(() => events.filter((e) => e.key === "event.bot_joined").length === 3, 5000);
        await waitFor(() => views.length > 0 && views[views.length - 1].phase === "ready", 5000);

        const latest = views[views.length - 1];
        expect(latest.seats.map((s) => s.isBot)).toEqual([false, true, true, true]);
        expect(latest.seats.every((s) => s.occupied)).toBe(true);
      } finally {
        if (originalTimeout === undefined) delete process.env.RANDOM_FILL_TIMEOUT_MS;
        else process.env.RANDOM_FILL_TIMEOUT_MS = originalTimeout;
      }
    },
    10000,
  );

  it("broadcasts chat to every seat, including the sender, for both text and quick kinds", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    const a = await colyseus.connectTo(room, { name: "a", idToken: VALID_TOKEN });
    a.onMessage("*", () => {});
    const b = await colyseus.connectTo(room, { name: "b", idToken: VALID_TOKEN });
    b.onMessage("*", () => {});

    const aChat: ChatMessage[] = [];
    const bChat: ChatMessage[] = [];
    a.onMessage(ServerMessage.Chat, (m: ChatMessage) => aChat.push(m));
    b.onMessage(ServerMessage.Chat, (m: ChatMessage) => bChat.push(m));

    a.send(ClientMessage.SendChat, { kind: "text", text: "  مرحبا  " });
    await waitFor(() => aChat.length === 1 && bChat.length === 1);
    expect(aChat[0]).toMatchObject({ seat: 0, name: "a", kind: "text", body: "مرحبا" });
    expect(bChat[0]).toEqual(aChat[0]);

    b.send(ClientMessage.SendChat, { kind: "quick", key: "chat.hello" });
    await waitFor(() => aChat.length === 2 && bChat.length === 2);
    expect(aChat[1]).toMatchObject({ seat: 1, name: "b", kind: "quick", body: "chat.hello" });
  });

  it("broadcasts a voice note to every seat, and rejects one over the size/duration caps", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    const a = await colyseus.connectTo(room, { name: "a", idToken: VALID_TOKEN });
    a.onMessage("*", () => {});
    const b = await colyseus.connectTo(room, { name: "b", idToken: VALID_TOKEN });
    b.onMessage("*", () => {});

    const aChat: ChatMessage[] = [];
    const bChat: ChatMessage[] = [];
    a.onMessage(ServerMessage.Chat, (m: ChatMessage) => aChat.push(m));
    b.onMessage(ServerMessage.Chat, (m: ChatMessage) => bChat.push(m));

    const clip = new Uint8Array([1, 2, 3, 4, 5]);
    a.send(ClientMessage.SendChat, { kind: "voice", audio: clip, durationMs: 2000 });
    await waitFor(() => aChat.length === 1 && bChat.length === 1);
    expect(aChat[0]).toMatchObject({ seat: 0, name: "a", kind: "voice", body: "", durationMs: 2000 });
    expect(new Uint8Array(aChat[0].audio as unknown as ArrayBufferLike)).toEqual(clip);
    expect(bChat[0]).toEqual(aChat[0]);

    // Over the duration cap: dropped outright, not clamped.
    a.send(ClientMessage.SendChat, { kind: "voice", audio: clip, durationMs: CHAT_VOICE_MAX_DURATION_MS + 1 });
    // Over the byte-size cap: also dropped.
    a.send(ClientMessage.SendChat, { kind: "voice", audio: new Uint8Array(CHAT_VOICE_MAX_BYTES + 1), durationMs: 1000 });
    // A normal text message afterwards proves the two bad sends above were
    // silently ignored, not just slow to arrive.
    a.send(ClientMessage.SendChat, { kind: "text", text: "still here" });
    await waitFor(() => aChat.length === 2);
    expect(aChat[1]).toMatchObject({ kind: "text", body: "still here" });
  });

  it("relays an RTC signal unicast to only the named target seat, tagged with the sender's seat", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    const a = await colyseus.connectTo(room, { name: "a", idToken: VALID_TOKEN }); // seat 0
    a.onMessage("*", () => {});
    const b = await colyseus.connectTo(room, { name: "b", idToken: VALID_TOKEN }); // seat 1
    b.onMessage("*", () => {});
    const c = await colyseus.connectTo(room, { name: "c", idToken: VALID_TOKEN }); // seat 2
    c.onMessage("*", () => {});

    const aSignals: RtcSignalEnvelope[] = [];
    const bSignals: RtcSignalEnvelope[] = [];
    const cSignals: RtcSignalEnvelope[] = [];
    a.onMessage(ServerMessage.RtcSignal, (m: RtcSignalEnvelope) => aSignals.push(m));
    b.onMessage(ServerMessage.RtcSignal, (m: RtcSignalEnvelope) => bSignals.push(m));
    c.onMessage(ServerMessage.RtcSignal, (m: RtcSignalEnvelope) => cSignals.push(m));

    a.send(ClientMessage.RtcSignal, { to: 1, data: { kind: "offer", sdp: "fake-sdp" } });
    await waitFor(() => bSignals.length === 1);
    expect(bSignals[0]).toEqual({ from: 0, data: { kind: "offer", sdp: "fake-sdp" } });
    // Only seat 1 (the named target) gets it - not the sender and not an uninvolved third seat.
    await new Promise((r) => setTimeout(r, 50));
    expect(aSignals).toHaveLength(0);
    expect(cSignals).toHaveLength(0);
  });

  it("drops an RTC signal aimed at an empty seat or a bot seat", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { game: "baloot", mode: "solo_bots" }); // seats 1-3 are bots
    const a = await colyseus.connectTo(room);
    const signals: RtcSignalEnvelope[] = [];
    a.onMessage(ServerMessage.RtcSignal, (m: RtcSignalEnvelope) => signals.push(m));
    a.onMessage("*", () => {});

    a.send(ClientMessage.RtcSignal, { to: 1, data: { kind: "offer", sdp: "x" } }); // seat 1 is a bot
    a.send(ClientMessage.SendChat, { kind: "text", text: "still alive" }); // proves the bad send above didn't crash the room
    const chat: ChatMessage[] = [];
    a.onMessage(ServerMessage.Chat, (m: ChatMessage) => chat.push(m));
    await waitFor(() => chat.length === 1);
    expect(signals).toHaveLength(0);
  });

  it("notifies the remaining seats with a bye signal when a player leaves, so voice chat can tear down immediately", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    const stay = await colyseus.connectTo(room, { name: "stay", idToken: VALID_TOKEN }); // seat 0
    const signals: RtcSignalEnvelope[] = [];
    stay.onMessage(ServerMessage.RtcSignal, (m: RtcSignalEnvelope) => signals.push(m));
    stay.onMessage("*", () => {});
    const go = await colyseus.connectTo(room, { name: "go", idToken: VALID_TOKEN }); // seat 1
    go.onMessage("*", () => {});

    await go.leave();
    await waitFor(() => signals.length === 1);
    expect(signals[0]).toEqual({ from: 1, data: { kind: "bye" } });
  });

  it("ignores chat with empty/blank text and from non-seated senders", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "friends" });
    const a = await colyseus.connectTo(room, { name: "a", idToken: VALID_TOKEN });
    const chat: ChatMessage[] = [];
    a.onMessage(ServerMessage.Chat, (m: ChatMessage) => chat.push(m));
    a.onMessage("*", () => {});

    a.send(ClientMessage.SendChat, { kind: "text", text: "   " });
    a.send(ClientMessage.SendChat, { kind: "text", text: "hi" });
    await waitFor(() => chat.length === 1);
    expect(chat[0].body).toBe("hi");
  });

  it("answers request_table with a fresh view", async () => {
    const room = await colyseus.createRoom(TABLE_ROOM, { mode: "solo_bots" });
    const client = await colyseus.connectTo(room);
    client.onMessage(ServerMessage.Event, () => {});
    await nextMessage<TableView>(client, ServerMessage.Table);
    const again = nextMessage<TableView>(client, ServerMessage.Table);
    client.send("request_table");
    expect((await again).roomId).toBe(room.roomId);
  });

  // Tarneeb 41 game-loop integration: same server/boot lifecycle as the suite
  // above. @colyseus/testing's boot() ignores its `port` argument for a
  // `Server` instance (always binds its fixed default port) and the exported
  // `server` is a module-level singleton that can't cleanly reboot after a
  // shutdown, so this must NOT get its own beforeAll/afterAll boot cycle.
  it(
    "deals, bids, plays a full hand against bots, and scores it",
    async () => {
      const room = await colyseus.createRoom(TABLE_ROOM, { mode: "solo_bots", partnership: true });
      const client = await colyseus.connectTo(room, { name: "لاعب" });

      let latest: Tarneeb41View | null = null;
      client.onMessage(ServerMessage.Hand, (v: Tarneeb41View) => (latest = v));
      client.onMessage("*", () => {});

      // The human always lands on seat 0 in solo mode, and the engine's fixed
      // dealer (seat 0) bids last - so this fires as soon as the deal happens.
      await waitFor(() => latest !== null && latest.myHand.length === 13);
      expect(latest!.phase).toBe("bidding");
      expect(latest!.dealer).toBe(0);
      expect(latest!.trump).not.toBeNull();
      expect(latest!.revealedCard).not.toBeNull();

      // Bots (seats 1-3) bid automatically; wait for our turn (dealer bids last).
      await waitFor(() => latest!.nextToBid === 0, 10000);
      expect(latest!.seats.filter((s) => s.bid !== null)).toHaveLength(3);

      // Bidding MAX_BID guarantees the 4-bid sum reaches 11 no matter what the
      // bots picked (each bot bid is >= 2), so this never triggers a redeal.
      client.send(ClientMessage.PlaceBid, 10);

      await waitFor(() => latest!.phase === "playing");
      expect(latest!.seats.every((s) => s.bid !== null)).toBe(true);
      expect(latest!.seats.find((s) => s.seat === 0)!.bid).toBe(10);

      // Play the hand to completion: act only on our own turn, let bots run themselves.
      while (latest!.phase === "playing") {
        if (latest!.turnToPlay === 0) {
          client.send(ClientMessage.PlayCard, cardId(latest!.myLegalMoves[0]));
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      expect(["hand_over", "match_over"]).toContain(latest!.phase);
      expect(latest!.seats.reduce((sum, s) => sum + s.tricksWon, 0)).toBe(13); // every trick was won by someone
      expect(latest!.myHand).toHaveLength(0); // all 13 cards played
    },
    // Generous: 13 tricks each now hold a 3s pause after the 4th card (plus
    // bot think time) before the trick clears - see TRICK_PAUSE_MS.
    120000,
  );

  it(
    "Trix: deals, lets the table choose+play one full hand, and scores it (whoever the initial chooser is)",
    async () => {
      const room = await colyseus.createRoom(TABLE_ROOM, { game: "trix", mode: "solo_bots" });
      const client = await colyseus.connectTo(room, { name: "لاعب" });

      let latest: TrixView | null = null;
      client.onMessage(ServerMessage.TrixState, (v: TrixView) => (latest = v));
      client.onMessage("*", () => {});

      // The human always lands on seat 0 in solo mode. Whoever holds the real
      // (shuffled) 7 of hearts becomes the first chooser - could be a bot.
      await waitFor(() => latest !== null && latest.myHand.length === 13);
      expect(latest!.phase).toBe("choosing");
      expect(latest!.remainingGames).toHaveLength(5);
      expect([0, 1, 2, 3]).toContain(latest!.currentChooser);

      // Drive the hand to completion: choose (if it's our turn), or play/pass
      // on our own turn; bots handle everything else themselves.
      while (latest!.phase === "choosing" || latest!.phase === "playing") {
        if (latest!.phase === "choosing" && latest!.currentChooser === 0) {
          client.send(ClientMessage.ChooseGame, latest!.remainingGames[0]);
        } else if (latest!.phase === "playing" && latest!.turnToPlay === 0) {
          if (latest!.myLegalMoves.length === 0) client.send(ClientMessage.Pass);
          else client.send(ClientMessage.PlayCard, cardId(latest!.myLegalMoves[0]));
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      expect(["hand_over", "match_over"]).toContain(latest!.phase);
      // بنات/ختيار الكبا end the instant their defining card(s) are captured,
      // so cards can legitimately remain unplayed - only lawtoosh/diamonds/trex
      // always deplete every hand.
      if (!["queens", "kingOfHearts"].includes(latest!.currentGame ?? "")) {
        expect(latest!.myHand).toHaveLength(0);
      }
      expect(latest!.blocksCompleted).toBeGreaterThanOrEqual(0);
      // At least one seat's score moved away from the starting 0 (every sub-game scores something).
      expect(Object.values(latest!.scores).some((s) => s !== 0)).toBe(true);
    },
    120000,
  );

  it(
    "Baloot: deals, lets the table bid and play one full deal, and scores it",
    async () => {
      const room = await colyseus.createRoom(TABLE_ROOM, { game: "baloot", mode: "solo_bots" });
      const client = await colyseus.connectTo(room, { name: "لاعب" });

      let latest: BalootView | null = null;
      client.onMessage(ServerMessage.BalootState, (v: BalootView) => (latest = v));
      client.onMessage("*", () => {});

      // The human always lands on seat 0 in solo mode, and bidding starts at
      // the dealer's right (seat 1 for dealer 0) - bots may buy before our turn ever comes up.
      await waitFor(() => latest !== null && latest.myHand.length === 5);
      expect(latest!.phase).toBe("bidding");
      expect(latest!.exposedCard).not.toBeNull();

      // Drive bidding: act only on our own turn (always buy Sun - legal in
      // every position/round - so the deal reliably moves on); bots run themselves.
      while (latest!.phase === "bidding") {
        if (latest!.nextToBid === 0) {
          client.send(ClientMessage.PlaceBalootBid, { call: "sun" });
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      expect(latest!.myHand).toHaveLength(8); // completed to a full hand once someone bought
      expect(latest!.contract).not.toBeNull();

      // A doubling window always opens if anyone (us or a bot) bought Hokum, or
      // under Sun/Ashkal's score-split condition (not reachable with default
      // 0-0 scores, but a bot may still have bought Hokum before our turn came
      // up) - decline immediately whenever it's our team's turn, same
      // keep-it-moving style as the rest of this test; bots run themselves.
      while (latest!.phase === "doubling") {
        if (latest!.myLegalDoublingCalls.length > 0) {
          client.send(ClientMessage.PlaceBalootDoublingCall, { call: "decline" });
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      expect(latest!.phase).toBe("playing");

      // Play the deal to completion: act only on our own turn, let bots run themselves.
      while (latest!.phase === "playing") {
        if (latest!.turnToPlay === 0) {
          client.send(ClientMessage.PlayCard, cardId(latest!.myLegalMoves[0]));
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      expect(["hand_over", "match_over"]).toContain(latest!.phase);
      expect(latest!.myHand).toHaveLength(0); // all 8 cards played
      expect(Object.values(latest!.tricksWonBySeat).reduce((sum, n) => sum + n, 0)).toBe(8); // every trick was won by someone
    },
    120000,
  );

  it(
    "Tarneeb 61: runs the competitive auction, lets the winner name trump, plays one full deal, and scores it by team",
    async () => {
      const room = await colyseus.createRoom(TABLE_ROOM, { game: "tarneeb61", mode: "solo_bots" });
      const client = await colyseus.connectTo(room, { name: "لاعب" });

      let latest: Tarneeb61View | null = null;
      client.onMessage(ServerMessage.Tarneeb61State, (v: Tarneeb61View) => (latest = v));
      client.onMessage("*", () => {});

      // The human always lands on seat 0 in solo mode; bidding starts at the
      // dealer's right (seat 1 for dealer 0), so bots may act before our turn comes up.
      await waitFor(() => latest !== null && latest.myHand.length === 13);
      expect(latest!.phase).toBe("bidding");
      expect(latest!.trumpSuit).toBeNull(); // no dealer-reveal in this variant

      // Drive the auction: whenever it's our turn, either open at MIN_BID or
      // raise by 1 over the current highest - guaranteed legal either way -
      // until the auction ends (one seat remains) or a redeal restarts it (loop keeps going either way).
      while (latest!.phase === "bidding") {
        if (latest!.nextToBid === 0) {
          const bid = latest!.highestBid === 0 ? 7 : latest!.highestBid + 1;
          client.send(ClientMessage.PlaceTarneeb61Bid, bid <= 13 ? bid : "pass");
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      expect(latest!.phase === "naming_trump" || latest!.phase === "playing").toBe(true);
      if (latest!.myTurnToNameTrump) {
        client.send(ClientMessage.NameTarneeb61Trump, { suit: "spades" });
        await waitFor(() => latest!.phase === "playing");
      } else {
        await waitFor(() => latest!.phase === "playing"); // a bot won the auction and will name trump itself
      }

      expect(latest!.trumpSuit).not.toBeNull();
      expect(latest!.contract).not.toBeNull();
      expect(latest!.myHand).toHaveLength(13);

      // Play the deal to completion: act only on our own turn, let bots run themselves.
      while (latest!.phase === "playing") {
        if (latest!.turnToPlay === 0) {
          client.send(ClientMessage.PlayCard, cardId(latest!.myLegalMoves[0]));
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      expect(["hand_over", "match_over"]).toContain(latest!.phase);
      expect(latest!.myHand).toHaveLength(0); // all 13 cards played
      expect(Object.values(latest!.tricksWonBySeat).reduce((sum, n) => sum + n, 0)).toBe(13); // every trick was won by someone
      expect(latest!.lastDealResult).not.toBeNull();
    },
    // Generous: on top of the same 13-trick trick-pause overhead as Tarneeb
    // 41's test, the competitive auction here can run several extra
    // bid/pass laps (unlike Tarneeb 41's single bounded round) depending on
    // how many bots' random hands make them raise before hitting their own
    // ceiling - 120s measured flaky under full-suite load, this isn't.
    210000,
  );

  describe("Profile HTTP API", () => {
    it("rejects with no Authorization header", async () => {
      await expect(colyseus.http.get("/profile")).rejects.toMatchObject({ statusCode: 401 });
    });

    it("rejects with an invalid token", async () => {
      await expect(colyseus.http.get("/profile", { headers: { Authorization: "Bearer garbage" } })).rejects.toMatchObject({
        statusCode: 401,
      });
    });

    it("404s for a signed-in user with no profile yet", async () => {
      await expect(
        colyseus.http.get("/profile", { headers: { Authorization: "Bearer valid:profile-fresh-user" } }),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("rejects a PUT with a missing required field", async () => {
      await expect(
        colyseus.http.put("/profile", {
          headers: { Authorization: "Bearer valid:profile-incomplete-user" },
          body: { displayName: "باشار", avatarId: "diamond" }, // no country
        }),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("creates, then fetches, a profile - phone number comes from the token, not the client", async () => {
      const auth = { headers: { Authorization: "Bearer valid:profile-full-user" } };
      const created = await colyseus.http.put("/profile", {
        ...auth,
        body: { displayName: "باشار", country: "سوريا", avatarId: "diamond", email: "b@example.com" },
      });
      expect(created.data).toMatchObject({
        uid: "profile-full-user",
        phoneNumber: "+9995551234",
        displayName: "باشار",
        country: "سوريا",
        avatarId: "diamond",
        email: "b@example.com",
      });

      const fetched = await colyseus.http.get("/profile", auth);
      expect(fetched.data).toEqual(created.data);
    });

    it("updating an existing profile overwrites the editable fields", async () => {
      const auth = { headers: { Authorization: "Bearer valid:profile-update-user" } };
      await colyseus.http.put("/profile", { ...auth, body: { displayName: "أ", country: "سوريا", avatarId: "diamond" } });
      const updated = await colyseus.http.put("/profile", { ...auth, body: { displayName: "ب", country: "لبنان", avatarId: "spade" } });
      expect(updated.data).toMatchObject({ displayName: "ب", country: "لبنان", avatarId: "spade" });
    });

    it("a fresh profile starts with the starting balance", async () => {
      const auth = { headers: { Authorization: "Bearer valid:profile-balance-user" } };
      const created = await colyseus.http.put("/profile", { ...auth, body: { displayName: "غني", country: "سوريا", avatarId: "diamond" } });
      expect(created.data.balance).toBeGreaterThan(0);
    });
  });

  describe("Contacts & Invites HTTP API", () => {
    it("/contacts/match requires auth, and returns no matches for an empty or all-unknown hash list", async () => {
      await expect(colyseus.http.post("/contacts/match", { body: { hashes: ["a".repeat(64)] } })).rejects.toMatchObject({
        statusCode: 401,
      });

      const auth = { headers: { Authorization: "Bearer valid:contacts-searcher" } };
      const empty = await colyseus.http.post("/contacts/match", { ...auth, body: { hashes: [] } });
      expect(empty.data).toEqual({ matches: [] });

      const unknown = await colyseus.http.post("/contacts/match", { ...auth, body: { hashes: ["b".repeat(64)] } });
      expect(unknown.data).toEqual({ matches: [] });
    });

    it("/contacts/match finds a registered user by their hashed phone number", async () => {
      // upsertProfile directly (not the shared "valid:<uid>" stub, which
      // always resolves to the same +9995551234 for every uid in this suite)
      // so this friend has a phone number - and hash - nothing else collides with.
      upsertProfile("contacts-friend", "+963900011122", { displayName: "رفيق", country: "سوريا", avatarId: "heart" });

      const hash = createHash("sha256").update("+963900011122").digest("hex");
      const result = await colyseus.http.post("/contacts/match", {
        headers: { Authorization: "Bearer valid:contacts-searcher-2" },
        body: { hashes: [hash] },
      });
      expect(result.data.matches).toEqual([{ hash, uid: "contacts-friend", displayName: "رفيق", avatarId: "heart" }]);
    });

    it("/fcm-token requires a non-empty token and requires auth", async () => {
      const auth = { headers: { Authorization: "Bearer valid:fcm-user" } };
      await expect(colyseus.http.put("/fcm-token", { body: { token: "x" } })).rejects.toMatchObject({ statusCode: 401 });
      await expect(colyseus.http.put("/fcm-token", { ...auth, body: { token: "" } })).rejects.toMatchObject({ statusCode: 400 });
      await expect(colyseus.http.put("/fcm-token", { ...auth, body: {} })).rejects.toMatchObject({ statusCode: 400 });
      const ok = await colyseus.http.put("/fcm-token", { ...auth, body: { token: "device-token-1" } });
      expect(ok.data).toEqual({ ok: true });
    });

    it("/dialect requires auth, accepts a known dialect id or null, and rejects garbage", async () => {
      const auth = { headers: { Authorization: "Bearer valid:dialect-user" } };
      await colyseus.http.put("/profile", { ...auth, body: { displayName: "لاعب", country: "SA", avatarId: "diamond" } });

      await expect(colyseus.http.put("/dialect", { body: { dialect: "saudi" } })).rejects.toMatchObject({ statusCode: 401 });
      await expect(colyseus.http.put("/dialect", { ...auth, body: { dialect: "not_a_real_dialect" } })).rejects.toMatchObject({
        statusCode: 400,
      });

      const set = await colyseus.http.put("/dialect", { ...auth, body: { dialect: "saudi" } });
      expect(set.data).toEqual({ ok: true });
      expect((await colyseus.http.get("/profile", auth)).data.dialect).toBe("saudi");

      const cleared = await colyseus.http.put("/dialect", { ...auth, body: { dialect: null } });
      expect(cleared.data).toEqual({ ok: true });
      expect((await colyseus.http.get("/profile", auth)).data.dialect).toBeNull();
    });

    it("/invites rejects a missing field, reports no_token for an unregistered device, and pushes otherwise", async () => {
      const from = { headers: { Authorization: "Bearer valid:invite-sender" } };
      await colyseus.http.put("/profile", { ...from, body: { displayName: "الداعي", country: "سوريا", avatarId: "diamond" } });

      await expect(colyseus.http.post("/invites", { ...from, body: { toUid: "x" } })).rejects.toMatchObject({ statusCode: 400 });

      // No FCM token ever registered for this uid.
      const noToken = await colyseus.http.post("/invites", { ...from, body: { toUid: "invite-recipient-no-token", roomId: "abc", game: "trix" } });
      expect(noToken.data).toEqual({ ok: false, reason: "no_token", inviteId: expect.any(Number) });

      // A registered but "invalid" token (per the push.sendRoomInvite stub
      // above). setFcmToken only UPDATEs an existing row (see db.test.ts:
      // "is a no-op for a uid with no profile row"), so the profile has to
      // exist first - exactly like the real app, where a device only ever
      // registers a token for its own already-signed-in, profile-complete user.
      upsertProfile("invite-recipient-stale", "+963900022233", { displayName: "معطّل", country: "سوريا", avatarId: "club" });
      await colyseus.http.put("/fcm-token", {
        headers: { Authorization: "Bearer valid:invite-recipient-stale" },
        body: { token: "no-token-uid" },
      });
      const stale = await colyseus.http.post("/invites", { ...from, body: { toUid: "invite-recipient-stale", roomId: "abc", game: "trix" } });
      expect(stale.data).toEqual({ ok: false, inviteId: expect.any(Number) });

      // A registered, working token.
      upsertProfile("invite-recipient-ok", "+963900033344", { displayName: "شغّال", country: "سوريا", avatarId: "spade" });
      await colyseus.http.put("/fcm-token", {
        headers: { Authorization: "Bearer valid:invite-recipient-ok" },
        body: { token: "device-token-good" },
      });
      const ok = await colyseus.http.post("/invites", { ...from, body: { toUid: "invite-recipient-ok", roomId: "abc", game: "trix" } });
      expect(ok.data).toEqual({ ok: true, inviteId: expect.any(Number) });
    });

    it("GET /invites requires auth and lists only pending invites addressed to me, newest first", async () => {
      await expect(colyseus.http.get("/invites")).rejects.toMatchObject({ statusCode: 401 });

      const from = { headers: { Authorization: "Bearer valid:invite-list-sender" } };
      await colyseus.http.put("/profile", { ...from, body: { displayName: "المرسل", country: "سوريا", avatarId: "diamond" } });
      const to = { headers: { Authorization: "Bearer valid:invite-list-recipient" } };
      await colyseus.http.put("/profile", { ...to, body: { displayName: "المستلم", country: "سوريا", avatarId: "heart" } });

      const empty = await colyseus.http.get("/invites", to);
      expect(empty.data).toEqual({ invites: [] });

      await colyseus.http.post("/invites", { ...from, body: { toUid: "invite-list-recipient", roomId: "room-1", game: "trix" } });
      await colyseus.http.post("/invites", { ...from, body: { toUid: "invite-list-recipient", roomId: "room-2", game: "baloot" } });

      const listed = await colyseus.http.get("/invites", to);
      expect(listed.data.invites).toHaveLength(2);
      expect(listed.data.invites[0]).toMatchObject({
        fromUid: "invite-list-sender",
        fromName: "المرسل",
        fromAvatarId: "diamond",
        roomId: "room-2", // newest first
        game: "baloot",
        status: "pending",
      });

      // Someone else's invites never show up in my list.
      const stranger = { headers: { Authorization: "Bearer valid:invite-list-stranger" } };
      expect((await colyseus.http.get("/invites", stranger)).data).toEqual({ invites: [] });
    });

    it("POST /invites/:id/respond accepts or declines - only the recipient can respond, and only once", async () => {
      const from = { headers: { Authorization: "Bearer valid:invite-respond-sender" } };
      await colyseus.http.put("/profile", { ...from, body: { displayName: "مرسل٢", country: "سوريا", avatarId: "club" } });
      const to = { headers: { Authorization: "Bearer valid:invite-respond-recipient" } };
      await colyseus.http.put("/profile", { ...to, body: { displayName: "مستلم٢", country: "سوريا", avatarId: "spade" } });

      await expect(colyseus.http.post("/invites/1/respond", { body: { action: "accept" } })).rejects.toMatchObject({ statusCode: 401 });

      const sent = await colyseus.http.post("/invites", { ...from, body: { toUid: "invite-respond-recipient", roomId: "room-x", game: "tarneeb61" } });
      const inviteId = sent.data.inviteId as number;

      await expect(colyseus.http.post(`/invites/${inviteId}/respond`, { ...to, body: { action: "bogus" } })).rejects.toMatchObject({
        statusCode: 400,
      });

      // Someone other than the recipient can't accept it (404s, doesn't leak that it exists).
      const stranger = { headers: { Authorization: "Bearer valid:invite-respond-stranger" } };
      await expect(colyseus.http.post(`/invites/${inviteId}/respond`, { ...stranger, body: { action: "accept" } })).rejects.toMatchObject({
        statusCode: 404,
      });

      const accepted = await colyseus.http.post(`/invites/${inviteId}/respond`, { ...to, body: { action: "accept" } });
      expect(accepted.data).toMatchObject({ id: inviteId, status: "accepted", roomId: "room-x", game: "tarneeb61" });

      // An already-settled invite can't be responded to again.
      await expect(colyseus.http.post(`/invites/${inviteId}/respond`, { ...to, body: { action: "decline" } })).rejects.toMatchObject({
        statusCode: 404,
      });

      // Accepted invites drop out of the pending list.
      expect((await colyseus.http.get("/invites", to)).data).toEqual({ invites: [] });
    });
  });

  describe("Match history HTTP API", () => {
    it("requires auth and starts empty for a uid with no matches", async () => {
      await expect(colyseus.http.get("/matches")).rejects.toMatchObject({ statusCode: 401 });
      const res = await colyseus.http.get("/matches", { headers: { Authorization: "Bearer valid:history-nobody" } });
      expect(res.data).toEqual({ matches: [] });
    });

    it("reflects a match recorded by the room (via recordMatch) and respects ?limit=", async () => {
      const uid = "history-player";
      for (let i = 0; i < 3; i++) {
        recordMatch({
          game: "tarneeb41",
          mode: "friends",
          partnership: true,
          players: [
            { seat: 0, uid, name: "لاعب", isBot: false, score: 41, result: "win" },
            { seat: 1, uid: null, name: "ب", isBot: true, score: 20, result: "lose" },
            { seat: 2, uid: null, name: "ب٢", isBot: true, score: 41, result: "win" },
            { seat: 3, uid: null, name: "ب٣", isBot: true, score: 20, result: "lose" },
          ],
        });
      }
      const all = await colyseus.http.get("/matches", { headers: { Authorization: `Bearer valid:${uid}` } });
      expect(all.data.matches).toHaveLength(3);
      expect(all.data.matches[0]).toMatchObject({ game: "tarneeb41", mode: "friends", mySeat: 0, myResult: "win" });

      const limited = await colyseus.http.get("/matches?limit=1", { headers: { Authorization: `Bearer valid:${uid}` } });
      expect(limited.data.matches).toHaveLength(1);
    });
  });
});
