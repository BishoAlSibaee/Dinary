/// Message type strings shared with the server (see shared/src/messages.ts).
/// Kept as plain constants (rather than importing shared/) since the Flutter
/// app has no TypeScript dependency - these must be kept in sync by hand.
library;

abstract final class ClientMessage {
  static const requestTable = 'request_table';
  static const placeBid = 'place_bid';
  static const playCard = 'play_card';
  static const chooseGame = 'choose_game';
  static const pass = 'pass';
  static const placeBalootBid = 'place_baloot_bid';
  static const placeBalootDoublingCall = 'place_baloot_doubling_call';
  static const placeTarneeb61Bid = 'place_tarneeb61_bid';
  static const nameTarneeb61Trump = 'name_tarneeb61_trump';
  static const sendChat = 'send_chat';
  static const rtcSignal = 'rtc_signal';
}

abstract final class ServerMessage {
  static const table = 'table';
  static const event = 'event';
  static const error = 'error';
  static const hand = 'hand';
  static const trixState = 'trix_state';
  static const balootState = 'baloot_state';
  static const tarneeb61State = 'tarneeb61_state';
  static const chat = 'chat';
  static const rtcSignal = 'rtc_signal';
}
