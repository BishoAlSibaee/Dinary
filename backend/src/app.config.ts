import { defineRoom, defineServer, WebSocketTransport } from "colyseus";
import express, { type NextFunction, type Request, type Response } from "express";
import { CHAT_VOICE_MAX_BYTES, DIALECTS, TABLE_ROOM } from "@dinari/shared";
import { TableRoom } from "./rooms/TableRoom";
import { phoneAuth, push, type VerifiedPhoneUser } from "./firebase";
import {
  createInvite,
  findByPhoneHashes,
  getFcmToken,
  getMatchHistory,
  getPendingInvites,
  getProfile,
  respondToInvite,
  setDialect,
  setFcmToken,
  upsertProfile,
  type ProfileInput,
} from "./db";

/** Default number of matches returned by GET /matches, and the hard cap on `?limit=`. */
const MATCH_HISTORY_DEFAULT_LIMIT = 20;
const MATCH_HISTORY_MAX_LIMIT = 100;

/**
 * Colyseus' WebSocketTransport defaults maxPayload to a tiny 4KB - fine for
 * plain game messages, but a voice note (see CHAT_VOICE_MAX_BYTES) needs
 * room for the actual audio bytes plus a bit of msgpack framing overhead.
 */
const WS_MAX_PAYLOAD_BYTES = CHAT_VOICE_MAX_BYTES + 16 * 1024;

interface AuthedRequest extends Request {
  user?: VerifiedPhoneUser;
}

/** Sanity cap on one /contacts/match request - a phone's address book is never anywhere near this. */
const CONTACT_MATCH_MAX_HASHES = 2000;
/** SHA-256 hex digests are always exactly 64 characters - reject anything else outright. */
const SHA256_HEX_LENGTH = 64;

/** Verifies the Firebase ID token in `Authorization: Bearer <token>` for the /profile routes. */
async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: "auth_required" });
    return;
  }
  try {
    req.user = await phoneAuth.verifyIdToken(token);
    next();
  } catch {
    res.status(401).json({ error: "auth_required" });
  }
}

export const server = defineServer({
  transport: new WebSocketTransport({ maxPayload: WS_MAX_PAYLOAD_BYTES }),
  rooms: {
    // Players only get matched into tables of the same game and play mode.
    [TABLE_ROOM]: defineRoom(TableRoom).filterBy(["game", "mode"]),
  },
  express: (app) => {
    app.get("/health", (_req, res) => {
      res.json({ ok: true, service: "dinari" });
    });

    app.use(express.json());

    // The one-time "complete your profile" step right after phone sign-in
    // (display name, country, avatar, optional email) - see
    // frontend/lib/screens/complete_profile_screen.dart.
    app.get("/profile", requireAuth, (req: AuthedRequest, res) => {
      const profile = getProfile(req.user!.uid);
      if (!profile) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json(profile);
    });

    app.put("/profile", requireAuth, (req: AuthedRequest, res) => {
      const body = req.body as Partial<Record<string, unknown>> | undefined;
      const displayName = typeof body?.displayName === "string" ? body.displayName.trim() : "";
      const country = typeof body?.country === "string" ? body.country.trim() : "";
      const avatarId = typeof body?.avatarId === "string" ? body.avatarId.trim() : "";
      const email = typeof body?.email === "string" ? body.email.trim() : "";
      if (!displayName || !country || !avatarId) {
        res.status(400).json({ error: "invalid_profile" });
        return;
      }
      const input: ProfileInput = {
        displayName: displayName.slice(0, 40),
        country,
        avatarId,
        email: email ? email.slice(0, 100) : null,
      };
      const profile = upsertProfile(req.user!.uid, req.user!.phoneNumber, input);
      res.json(profile);
    });

    // Recent finished matches for the signed-in player, newest first (see
    // recordMatch in db.ts, called from TableRoom when a match ends). The
    // player's current coin balance is already on their /profile response.
    app.get("/matches", requireAuth, (req: AuthedRequest, res) => {
      const requested = Number(req.query.limit);
      const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, MATCH_HISTORY_MAX_LIMIT) : MATCH_HISTORY_DEFAULT_LIMIT;
      res.json({ matches: getMatchHistory(req.user!.uid, limit) });
    });

    // Friends mode, step 1: the client hashes its device contacts (SHA-256 of
    // normalized E.164 numbers, see contacts_service.dart) and sends only the
    // hashes here - the raw address book never leaves the device. Returns the
    // registered users among them, to invite via /invites.
    app.post("/contacts/match", requireAuth, (req: AuthedRequest, res) => {
      const body = req.body as Partial<Record<string, unknown>> | undefined;
      const hashes = Array.isArray(body?.hashes) ? body.hashes : null;
      if (!hashes || hashes.length === 0) {
        res.json({ matches: [] });
        return;
      }
      if (hashes.length > CONTACT_MATCH_MAX_HASHES) {
        res.status(400).json({ error: "too_many_hashes" });
        return;
      }
      const valid = hashes.filter((h): h is string => typeof h === "string" && h.length === SHA256_HEX_LENGTH);
      const matches = findByPhoneHashes(valid, req.user!.uid);
      res.json({ matches });
    });

    // Registers/refreshes this device's FCM token so /invites can push to it.
    app.put("/fcm-token", requireAuth, (req: AuthedRequest, res) => {
      const body = req.body as Partial<Record<string, unknown>> | undefined;
      const token = typeof body?.token === "string" ? body.token.trim() : "";
      if (!token) {
        res.status(400).json({ error: "invalid_token" });
        return;
      }
      setFcmToken(req.user!.uid, token);
      res.json({ ok: true });
    });

    // Explicit dialect override (see nav.account's dialect setting) - null
    // clears it, going back to auto-detecting from the profile's `country`
    // (the client owns that mapping, see dialect_detection.dart). Accepts
    // any id from the full DIALECTS list, not just the ones with a shipped
    // pack yet - same "aspirational list" leniency as GAME_IDS elsewhere.
    app.put("/dialect", requireAuth, (req: AuthedRequest, res) => {
      const body = req.body as Partial<Record<string, unknown>> | undefined;
      const dialect = body?.dialect;
      if (dialect !== null && !(typeof dialect === "string" && (DIALECTS as readonly string[]).includes(dialect))) {
        res.status(400).json({ error: "invalid_dialect" });
        return;
      }
      setDialect(req.user!.uid, dialect);
      res.json({ ok: true });
    });

    // Friends mode, step 2: persist the invite (so it shows up in the
    // recipient's Invites tab even if the push below never lands), then
    // best-effort push a "join my room" notification - a friend with no
    // token (never granted notification permission, or hasn't opened the
    // app on this install) just doesn't get pushed; the room code share
    // (WhatsApp/copy) and the Invites tab are always the fallback.
    app.post("/invites", requireAuth, (req: AuthedRequest, res) => {
      const body = req.body as Partial<Record<string, unknown>> | undefined;
      const toUid = typeof body?.toUid === "string" ? body.toUid : "";
      const roomId = typeof body?.roomId === "string" ? body.roomId : "";
      const game = typeof body?.game === "string" ? body.game : "";
      if (!toUid || !roomId || !game) {
        res.status(400).json({ error: "invalid_invite" });
        return;
      }
      const invite = createInvite(req.user!.uid, toUid, roomId, game);
      const token = getFcmToken(toUid);
      if (!token) {
        res.json({ ok: false, reason: "no_token", inviteId: invite.id });
        return;
      }
      const fromName = getProfile(req.user!.uid)?.displayName ?? "صديقك";
      push.sendRoomInvite(token, { fromName, roomId, game, inviteId: invite.id }).then((sent) => {
        res.json({ ok: sent, inviteId: invite.id });
      });
    });

    // Invites tab: pending invites addressed to the signed-in player, newest
    // first - durable, unlike the transient FCM push (see createInvite in db.ts).
    app.get("/invites", requireAuth, (req: AuthedRequest, res) => {
      res.json({ invites: getPendingInvites(req.user!.uid) });
    });

    // Accept/decline a pending invite. Only the recipient can respond (enforced
    // in respondToInvite via to_uid = uid), and only once (status must still be
    // 'pending') - a stale tap on an already-settled invite 404s instead of
    // silently re-applying it. Accepting doesn't join the room server-side -
    // the client still joins `roomId` itself, same as a live push tap today.
    app.post("/invites/:id/respond", requireAuth, (req: AuthedRequest, res) => {
      const id = Number(req.params.id);
      const action = (req.body as Partial<Record<string, unknown>> | undefined)?.action;
      if (!Number.isInteger(id) || (action !== "accept" && action !== "decline")) {
        res.status(400).json({ error: "invalid_request" });
        return;
      }
      const invite = respondToInvite(id, req.user!.uid, action === "accept" ? "accepted" : "declined");
      if (!invite) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json(invite);
    });
  },
});
