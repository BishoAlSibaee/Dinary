import type { SeatIndex } from "./table";

/**
 * Live voice chat signaling (see PLANS/discussion: full mesh topology, STUN-only ICE,
 * auto-connect once the table reaches `TablePhase === "ready"`). The server never looks
 * inside `data` - it's opaque SDP/ICE payload the two Flutter clients negotiate directly;
 * `TableRoom` only relays each signal from the sender's seat to the named target seat
 * (seat-targeted unicast, unlike chat's broadcast - see handleRtcSignal in TableRoom.ts).
 * No signaling for a bot seat is ever sent - bots have no audio.
 */
export type RtcSignalData =
  | { kind: "offer"; sdp: string }
  | { kind: "answer"; sdp: string }
  | { kind: "ice_candidate"; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null }
  /** Sent when a peer connection is being torn down (e.g. the sender left the table) - lets the other side clean up without waiting on an ICE/connection-state timeout. */
  | { kind: "bye" };

/** Payload shape for ClientMessage.RtcSignal - `to` must be a currently-occupied, non-bot seat (enforced server-side). */
export interface RtcSignalMessage {
  to: SeatIndex;
  data: RtcSignalData;
}

/** Payload shape for ServerMessage.RtcSignal, delivered only to the named `to` seat's client. */
export interface RtcSignalEnvelope {
  from: SeatIndex;
  data: RtcSignalData;
}
