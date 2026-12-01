import type { SeatIndex } from "./table";

/**
 * In-room text chat. Like game events, quick-chat messages carry a dialect
 * key (e.g. "chat.hello") rather than resolved text - the server never picks
 * the player's words, so each client renders it in its own dialect pack.
 * Free text is sent and shown as-is. Voice notes are short recorded clips,
 * broadcast (not persisted) exactly like text/quick - see handleChat in
 * backend/src/rooms/TableRoom.ts and contacts_service-style client encoding
 * in frontend/lib/widgets/chat_sheet.dart.
 */
export type ChatOutgoing =
  | { kind: "text"; text: string }
  | { kind: "quick"; key: string }
  | { kind: "voice"; audio: Uint8Array; durationMs: number };

/** Longest free-text chat message accepted (characters, after trimming). */
export const CHAT_TEXT_MAX_LENGTH = 200;
/** Longest quick-chat key accepted (sanity cap - keys are short dialect ids like "chat.hello"). */
export const CHAT_QUICK_KEY_MAX_LENGTH = 64;
/** Longest voice note accepted, in milliseconds - the client also enforces this while recording. */
export const CHAT_VOICE_MAX_DURATION_MS = 30_000;
/** Hard cap on a voice note's encoded size (a compressed 30s clip is nowhere near this - guards against a modified client). */
export const CHAT_VOICE_MAX_BYTES = 400 * 1024;

export interface ChatMessage {
  seat: SeatIndex;
  name: string;
  kind: "text" | "quick" | "voice";
  /** Free text for kind "text", the dialect key for kind "quick", empty for kind "voice". */
  body: string;
  /** Present only for kind "voice": the encoded audio clip (AAC/M4A). */
  audio?: Uint8Array;
  /** Present only for kind "voice". */
  durationMs?: number;
  /** Unix ms timestamp, set by the server. */
  ts: number;
}
