import type { TableView } from "./table";
import type { GameEvent } from "./events";
import type { Tarneeb41View } from "./tarneeb41";
import type { TrixView } from "./trix";
import type { BalootBidCall, BalootDoublingCall, BalootView } from "./baloot";
import type { Tarneeb61View } from "./tarneeb61";
import type { Suit } from "./cards";
import type { ChatMessage } from "./chat";
import type { RtcSignalEnvelope } from "./webrtc";

/** Message types a client may send to a table room. */
export const ClientMessage = {
  /** Ask the server to resend the current table view. */
  RequestTable: "request_table",
  /** Payload: the bid value (a plain number). Tarneeb 41 bidding phase only. */
  PlaceBid: "place_bid",
  /** Payload: the card id being played (e.g. "hearts-14"). Used by any trick-based game. */
  PlayCard: "play_card",
  /** Payload: a TrixGameType string. Trix "choosing" phase only. */
  ChooseGame: "choose_game",
  /** No payload. Trix Trex sub-game only, when the sender genuinely has no legal move. */
  Pass: "pass",
  /** Payload: { call: BalootBidCall; suit?: Suit }. `suit` only matters (and is required) for a round-2 Hokum call. Baloot bidding phase only. */
  PlaceBalootBid: "place_baloot_bid",
  /** Payload: { call: BalootDoublingCall | "decline"; locked?: boolean }. `locked` only matters for a Hokum "double"/"four" call. Baloot doubling phase only. */
  PlaceBalootDoublingCall: "place_baloot_doubling_call",
  /** Payload: the bid value (a plain number, 7-13) or the string "pass". Tarneeb 61 bidding phase only. */
  PlaceTarneeb61Bid: "place_tarneeb61_bid",
  /** Payload: { suit: Suit }. Tarneeb 61, only legal for the auction's winner right after bidding ends. */
  NameTarneeb61Trump: "name_tarneeb61_trump",
  /** Payload: ChatOutgoing. In-room text chat, any phase. */
  SendChat: "send_chat",
  /** Payload: RtcSignalMessage. Live voice chat signaling relay - see webrtc.ts. */
  RtcSignal: "rtc_signal",
} as const;

/** Message types the server sends to clients. */
export const ServerMessage = {
  /** Payload: TableView (personalised for the receiver). */
  Table: "table",
  /** Payload: GameEvent. */
  Event: "event",
  /** Payload: { code: string } - a move/request was rejected. */
  Error: "error",
  /** Payload: Tarneeb41View (personalised for the receiver). */
  Hand: "hand",
  /** Payload: TrixView (personalised for the receiver). */
  TrixState: "trix_state",
  /** Payload: BalootView (personalised for the receiver). */
  BalootState: "baloot_state",
  /** Payload: Tarneeb61View (personalised for the receiver). */
  Tarneeb61State: "tarneeb61_state",
  /** Payload: ChatMessage. Broadcast to every seat, including the sender. */
  Chat: "chat",
  /** Payload: RtcSignalEnvelope. Unicast - delivered only to the signal's target seat. */
  RtcSignal: "rtc_signal",
} as const;

export interface ServerMessagePayloads {
  [ServerMessage.Table]: TableView;
  [ServerMessage.Event]: GameEvent;
  [ServerMessage.Error]: { code: string };
  [ServerMessage.Hand]: Tarneeb41View;
  [ServerMessage.TrixState]: TrixView;
  [ServerMessage.BalootState]: BalootView;
  [ServerMessage.Tarneeb61State]: Tarneeb61View;
  [ServerMessage.Chat]: ChatMessage;
  [ServerMessage.RtcSignal]: RtcSignalEnvelope;
}

/** Payload shape for ClientMessage.PlaceBalootBid. */
export interface BalootBidMessage {
  call: BalootBidCall;
  suit?: Suit;
}

/** Payload shape for ClientMessage.PlaceBalootDoublingCall. */
export interface BalootDoublingMessage {
  call: BalootDoublingCall | "decline";
  locked?: boolean;
}

/** Payload shape for ClientMessage.NameTarneeb61Trump. */
export interface Tarneeb61TrumpMessage {
  suit: Suit;
}
