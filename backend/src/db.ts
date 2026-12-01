import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { join } from "node:path";

/** User profile, collected once right after phone verification (see /profile routes in app.config.ts). */
export interface UserProfile {
  uid: string;
  phoneNumber: string | null;
  displayName: string;
  country: string;
  avatarId: string;
  email: string | null;
  /** Virtual in-game currency (see recordMatch below) - no real-money value or purchase path yet. */
  balance: number;
  /**
   * Explicit dialect override (see PUT /dialect) - a DialectId string, or
   * null to auto-detect from `country` instead (see dialect_detection.dart
   * on the client, which owns the country/locale -> dialect mapping; the
   * server just stores whatever id the client already resolved and sends).
   */
  dialect: string | null;
  createdAt: number;
  updatedAt: number;
}

/** New profiles start with this many coins - just enough to feel like a real balance from the first match. */
export const STARTING_BALANCE = 1000;
/** Coins awarded per registered (signed-in) player when a match ends - solo-vs-bots never awards these, since that mode has no uid to credit. */
export const COINS_FOR_WIN = 50;
export const COINS_FOR_TIE = 25;
export const COINS_FOR_LOSS = 10;

/**
 * A registered user found by matching a hashed contact phone number. `hash`
 * echoes back the input hash that matched, so the client can map the result
 * back to the local contact it computed that hash from (the server never
 * saw - and can't reconstruct - which contact name goes with it).
 */
export interface ContactMatch {
  hash: string;
  uid: string;
  displayName: string;
  avatarId: string;
}

/**
 * SHA-256 of a normalized E.164 phone number (e.g. "+963912345678"), hex
 * encoded. The client hashes its own contacts client-side with the exact
 * same normalization + algorithm (see contacts_service.dart) and only ever
 * sends hashes to /contacts/match - never the raw address book. This is a
 * best-effort privacy measure (not full private set intersection), matching
 * what the product spec asks for.
 */
export function hashPhoneNumber(e164: string): string {
  return createHash("sha256").update(e164).digest("hex");
}

export type ProfileInput = Pick<UserProfile, "displayName" | "country" | "avatarId"> & { email?: string | null };

const db = new Database(process.env.DINARI_DB_PATH ?? join(__dirname, "..", "dinari.db"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    phone_number TEXT,
    phone_hash TEXT,
    display_name TEXT NOT NULL,
    country TEXT NOT NULL,
    avatar_id TEXT NOT NULL,
    email TEXT,
    fcm_token TEXT,
    balance INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )
`);
// Migrate pre-existing dev databases created before phone_hash/fcm_token/balance
// existed (CREATE TABLE IF NOT EXISTS doesn't add columns to an existing table).
const existingColumns = new Set((db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name));
if (!existingColumns.has("phone_hash")) db.exec("ALTER TABLE users ADD COLUMN phone_hash TEXT");
if (!existingColumns.has("fcm_token")) db.exec("ALTER TABLE users ADD COLUMN fcm_token TEXT");
if (!existingColumns.has("balance")) {
  // Backfill STARTING_BALANCE, not 0 - these are existing profiles that
  // predate the currency feature, not new signups the DEFAULT 0 is for.
  db.exec(`ALTER TABLE users ADD COLUMN balance INTEGER NOT NULL DEFAULT ${STARTING_BALANCE}`);
}
if (!existingColumns.has("dialect")) db.exec("ALTER TABLE users ADD COLUMN dialect TEXT");

db.exec(`CREATE INDEX IF NOT EXISTS idx_users_phone_hash ON users (phone_hash)`);

// One row per finished match; match_players holds each seat's outcome and is
// how a uid's match history (and coin history, via coins_delta) is queried.
db.exec(`
  CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game TEXT NOT NULL,
    mode TEXT NOT NULL,
    partnership INTEGER NOT NULL,
    finished_at INTEGER NOT NULL
  )
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS match_players (
    match_id INTEGER NOT NULL REFERENCES matches(id),
    seat INTEGER NOT NULL,
    uid TEXT,
    name TEXT NOT NULL,
    is_bot INTEGER NOT NULL,
    score INTEGER NOT NULL,
    result TEXT NOT NULL,
    coins_delta INTEGER NOT NULL DEFAULT 0
  )
`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_match_players_uid ON match_players (uid)`);

// A sent friend-room invite, persisted independently of whether its FCM push
// actually reaches the recipient's device (see POST /invites in
// app.config.ts) - this is what GET /invites lists even if the live push
// was missed (no token, app closed, permission denied, ...).
db.exec(`
  CREATE TABLE IF NOT EXISTS invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_uid TEXT NOT NULL,
    to_uid TEXT NOT NULL,
    room_id TEXT NOT NULL,
    game TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )
`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_invites_to_uid ON invites (to_uid)`);

interface UserRow {
  uid: string;
  phone_number: string | null;
  phone_hash: string | null;
  display_name: string;
  country: string;
  avatar_id: string;
  email: string | null;
  fcm_token: string | null;
  balance: number;
  dialect: string | null;
  created_at: number;
  updated_at: number;
}

function toProfile(row: UserRow): UserProfile {
  return {
    uid: row.uid,
    phoneNumber: row.phone_number,
    displayName: row.display_name,
    country: row.country,
    avatarId: row.avatar_id,
    email: row.email,
    balance: row.balance,
    dialect: row.dialect,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getProfile(uid: string): UserProfile | null {
  const row = db.prepare("SELECT * FROM users WHERE uid = ?").get(uid) as UserRow | undefined;
  return row ? toProfile(row) : null;
}

/** Creates the profile if missing, otherwise overwrites the editable fields (phone number is kept from the auth token, not user-editable). */
export function upsertProfile(uid: string, phoneNumber: string | null, input: ProfileInput): UserProfile {
  const now = Date.now();
  const phoneHash = phoneNumber ? hashPhoneNumber(phoneNumber) : null;
  db.prepare(
    `INSERT INTO users (uid, phone_number, phone_hash, display_name, country, avatar_id, email, balance, created_at, updated_at)
     VALUES (@uid, @phoneNumber, @phoneHash, @displayName, @country, @avatarId, @email, @startingBalance, @now, @now)
     ON CONFLICT(uid) DO UPDATE SET
       phone_number = @phoneNumber,
       phone_hash = @phoneHash,
       display_name = @displayName,
       country = @country,
       avatar_id = @avatarId,
       email = @email,
       updated_at = @now`,
  ).run({
    uid,
    phoneNumber,
    phoneHash,
    displayName: input.displayName,
    country: input.country,
    avatarId: input.avatarId,
    email: input.email ?? null,
    startingBalance: STARTING_BALANCE,
    now,
  });
  return getProfile(uid)!;
}

/**
 * Looks up registered users whose phone hash is in the given set (see
 * hashPhoneNumber) - the server-side half of contact matching. `excludeUid`
 * drops the requester themself from their own results. Capped by the caller
 * (see CONTACT_MATCH_MAX_HASHES in app.config.ts) before this ever runs.
 */
export function findByPhoneHashes(hashes: string[], excludeUid: string): ContactMatch[] {
  if (hashes.length === 0) return [];
  const placeholders = hashes.map(() => "?").join(",");
  const rows = db
    .prepare(`SELECT phone_hash, uid, display_name, avatar_id FROM users WHERE phone_hash IN (${placeholders}) AND uid != ?`)
    .all(...hashes, excludeUid) as { phone_hash: string; uid: string; display_name: string; avatar_id: string }[];
  return rows.map((r) => ({ hash: r.phone_hash, uid: r.uid, displayName: r.display_name, avatarId: r.avatar_id }));
}

/** Stores/refreshes the device's FCM registration token, used to push room invites. */
export function setFcmToken(uid: string, token: string): void {
  db.prepare("UPDATE users SET fcm_token = ?, updated_at = ? WHERE uid = ?").run(token, Date.now(), uid);
}

export function getFcmToken(uid: string): string | null {
  const row = db.prepare("SELECT fcm_token FROM users WHERE uid = ?").get(uid) as { fcm_token: string | null } | undefined;
  return row?.fcm_token ?? null;
}

/**
 * Sets (or clears, via null) the player's explicit dialect override - see
 * PUT /dialect in app.config.ts. Null means "go back to auto-detecting from
 * `country`" (the client owns that mapping - see dialect_detection.dart).
 */
export function setDialect(uid: string, dialect: string | null): void {
  db.prepare("UPDATE users SET dialect = ?, updated_at = ? WHERE uid = ?").run(dialect, Date.now(), uid);
}

export type InviteStatus = "pending" | "accepted" | "declined";

/** A friend-room invite as shown in the recipient's Invites tab (see GET /invites in app.config.ts) - joined with the sender's profile for display. */
export interface Invite {
  id: number;
  fromUid: string;
  fromName: string;
  fromAvatarId: string;
  roomId: string;
  game: string;
  status: InviteStatus;
  createdAt: number;
}

interface InviteRow {
  id: number;
  from_uid: string;
  from_name: string;
  from_avatar_id: string;
  room_id: string;
  game: string;
  status: InviteStatus;
  created_at: number;
}

function toInvite(row: InviteRow): Invite {
  return {
    id: row.id,
    fromUid: row.from_uid,
    fromName: row.from_name,
    fromAvatarId: row.from_avatar_id,
    roomId: row.room_id,
    game: row.game,
    status: row.status,
    createdAt: row.created_at,
  };
}

const INVITE_SELECT = `
  SELECT i.id, i.from_uid, u.display_name as from_name, u.avatar_id as from_avatar_id, i.room_id, i.game, i.status, i.created_at
  FROM invites i JOIN users u ON u.uid = i.from_uid
`;

export function getInvite(id: number): Invite | null {
  const row = db.prepare(`${INVITE_SELECT} WHERE i.id = ?`).get(id) as InviteRow | undefined;
  return row ? toInvite(row) : null;
}

/**
 * Persists a new pending invite (see POST /invites in app.config.ts) - a
 * durable record a recipient can see in their Invites tab regardless of
 * whether the accompanying FCM push is ever delivered (no token, permission
 * denied, app closed, ...). `fromUid` must already have a profile row (the
 * join in INVITE_SELECT depends on it), which every signed-in sender has.
 */
export function createInvite(fromUid: string, toUid: string, roomId: string, game: string): Invite {
  const now = Date.now();
  const id = db
    .prepare(`INSERT INTO invites (from_uid, to_uid, room_id, game, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)`)
    .run(fromUid, toUid, roomId, game, now, now).lastInsertRowid as number;
  return getInvite(id)!;
}

/** Pending invites addressed to `uid`, newest first - see GET /invites. */
export function getPendingInvites(uid: string): Invite[] {
  const rows = db.prepare(`${INVITE_SELECT} WHERE i.to_uid = ? AND i.status = 'pending' ORDER BY i.created_at DESC`).all(uid) as InviteRow[];
  return rows.map(toInvite);
}

/**
 * Marks a pending invite accepted/declined - only the recipient may respond
 * (`uid` must match the invite's `to_uid`), and only while it's still
 * pending (the WHERE guards against double-responding to the same invite).
 * Returns null if the id doesn't exist, isn't addressed to this uid, or was
 * already responded to.
 */
export function respondToInvite(id: number, uid: string, status: "accepted" | "declined"): Invite | null {
  const result = db
    .prepare(`UPDATE invites SET status = ?, updated_at = ? WHERE id = ? AND to_uid = ? AND status = 'pending'`)
    .run(status, Date.now(), id, uid);
  if (result.changes === 0) return null;
  return getInvite(id);
}

/** One seat's outcome in a finished match, as TableRoom computes it from the game engine's final snapshot. */
export interface MatchPlayerResult {
  seat: number;
  /** Null for a guest (solo-vs-bots) or a bot seat - neither has an account to credit or show history to. */
  uid: string | null;
  name: string;
  isBot: boolean;
  score: number;
  result: "win" | "lose" | "tie";
}

export interface RecordMatchInput {
  game: string;
  mode: string;
  partnership: boolean;
  players: MatchPlayerResult[];
}

/** A finished match as shown in a player's own history (see GET /matches in app.config.ts). */
export interface MatchHistoryEntry {
  matchId: number;
  game: string;
  mode: string;
  partnership: boolean;
  finishedAt: number;
  mySeat: number;
  myScore: number;
  myResult: "win" | "lose" | "tie";
  coinsDelta: number;
  players: { seat: number; name: string; isBot: boolean; score: number; result: "win" | "lose" | "tie" }[];
}

function coinsFor(result: "win" | "lose" | "tie"): number {
  switch (result) {
    case "win":
      return COINS_FOR_WIN;
    case "tie":
      return COINS_FOR_TIE;
    case "lose":
      return COINS_FOR_LOSS;
  }
}

const insertMatch = db.prepare(`INSERT INTO matches (game, mode, partnership, finished_at) VALUES (@game, @mode, @partnership, @finishedAt)`);
const insertMatchPlayer = db.prepare(
  `INSERT INTO match_players (match_id, seat, uid, name, is_bot, score, result, coins_delta)
   VALUES (@matchId, @seat, @uid, @name, @isBot, @score, @result, @coinsDelta)`,
);
const addToBalance = db.prepare(`UPDATE users SET balance = balance + @delta, updated_at = @now WHERE uid = @uid`);

/**
 * Records a finished match and credits coins to every registered (non-bot,
 * non-guest) player in the same transaction - so a crash between the two
 * can't leave history and balance out of sync. Solo-vs-bots players always
 * have `uid: null` here (that mode never signs in), so they're recorded for
 * completeness but never credited - the intended anti-farming behavior falls
 * out of that naturally, with no special-casing needed.
 */
export const recordMatch = db.transaction((input: RecordMatchInput): void => {
  const now = Date.now();
  const matchId = insertMatch.run({ game: input.game, mode: input.mode, partnership: input.partnership ? 1 : 0, finishedAt: now })
    .lastInsertRowid as number;
  for (const player of input.players) {
    const coinsDelta = player.uid ? coinsFor(player.result) : 0;
    insertMatchPlayer.run({
      matchId,
      seat: player.seat,
      uid: player.uid,
      name: player.name,
      isBot: player.isBot ? 1 : 0,
      score: player.score,
      result: player.result,
      coinsDelta,
    });
    if (player.uid && coinsDelta !== 0) addToBalance.run({ uid: player.uid, delta: coinsDelta, now });
  }
});

/** Most recent finished matches a uid took part in, newest first. */
export function getMatchHistory(uid: string, limit = 20): MatchHistoryEntry[] {
  const rows = db
    .prepare(
      `SELECT m.id as match_id, m.game, m.mode, m.partnership, m.finished_at,
              mp.seat as my_seat, mp.score as my_score, mp.result as my_result, mp.coins_delta
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
       WHERE mp.uid = ?
       ORDER BY m.finished_at DESC
       LIMIT ?`,
    )
    .all(uid, limit) as {
    match_id: number;
    game: string;
    mode: string;
    partnership: number;
    finished_at: number;
    my_seat: number;
    my_score: number;
    my_result: "win" | "lose" | "tie";
    coins_delta: number;
  }[];

  const allPlayers = db.prepare(`SELECT match_id, seat, name, is_bot, score, result FROM match_players WHERE match_id = ? ORDER BY seat`);
  return rows.map((r) => ({
    matchId: r.match_id,
    game: r.game,
    mode: r.mode,
    partnership: r.partnership === 1,
    finishedAt: r.finished_at,
    mySeat: r.my_seat,
    myScore: r.my_score,
    myResult: r.my_result,
    coinsDelta: r.coins_delta,
    players: (allPlayers.all(r.match_id) as { seat: number; name: string; is_bot: number; score: number; result: "win" | "lose" | "tie" }[]).map(
      (p) => ({ seat: p.seat, name: p.name, isBot: p.is_bot === 1, score: p.score, result: p.result }),
    ),
  }));
}
