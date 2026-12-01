import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getMessaging } from "firebase-admin/messaging";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Verified identity extracted from a Firebase phone-auth ID token. */
export interface VerifiedPhoneUser {
  uid: string;
  phoneNumber: string | null;
}

function initFirebase(): void {
  if (getApps().length > 0) return;
  const keyPath = join(__dirname, "..", "firebase-service-account.json");
  const serviceAccount = JSON.parse(readFileSync(keyPath, "utf8"));
  initializeApp({ credential: cert(serviceAccount) });
}

/**
 * Mutable so tests can swap `verifyIdToken` for a stub - same pattern as the
 * injectable `rng`/`deckProvider` on the game engines, kept hermetic without
 * needing a mocking library or real Firebase network calls in CI.
 */
export const phoneAuth = {
  async verifyIdToken(idToken: string): Promise<VerifiedPhoneUser> {
    initFirebase();
    const decoded = await getAuth().verifyIdToken(idToken);
    return { uid: decoded.uid, phoneNumber: decoded.phone_number ?? null };
  },
};

/** Data payload for a room-invite push notification (see /invites in app.config.ts). */
export interface RoomInvitePush {
  fromName: string;
  roomId: string;
  game: string;
  /** The persisted invite row's id (see createInvite in db.ts) - lets a tap resolve/accept this exact invite, not just deep-link by roomId/game. */
  inviteId: number;
}

/**
 * Mutable like `phoneAuth` above, so a future test can stub this out instead
 * of hitting real FCM. Returns false (instead of throwing) when the token is
 * stale/invalid, since an invite failing silently is preferable to a 500 for
 * something as soft as a push notification.
 */
export const push = {
  async sendRoomInvite(token: string, invite: RoomInvitePush): Promise<boolean> {
    initFirebase();
    try {
      await getMessaging().send({
        token,
        notification: {
          title: invite.fromName,
          body: `${invite.fromName} دعاك للعب - اضغط للانضمام`,
        },
        data: { type: "room_invite", roomId: invite.roomId, game: invite.game, fromName: invite.fromName, inviteId: String(invite.inviteId) },
        android: { priority: "high" },
        apns: { payload: { aps: { sound: "default" } } },
      });
      return true;
    } catch {
      return false;
    }
  },
};
