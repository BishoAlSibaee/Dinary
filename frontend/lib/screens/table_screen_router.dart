import 'package:flutter/material.dart';

import '../net/colyseus_client.dart';
import 'baloot_table_screen.dart';
import 'table_screen.dart';
import 'tarneeb61_table_screen.dart';
import 'trix_table_screen.dart';

/// Picks the right table screen widget for `game` (see shared/src/table.ts
/// GAME_IDS). The single source of truth for this mapping - used by
/// HomeScreen (direct play), PushService (a tapped invite notification), and
/// the Invites tab (accepting a persisted invite) - so adding a game only
/// means adding one case here instead of three places staying in sync by hand.
Widget tableScreenFor({
  required String game,
  required String serverUrl,
  required Map<String, Object?> options,
  JoinMode joinMode = JoinMode.create,
  String? roomId,
}) {
  switch (game) {
    case 'trix':
      return TrixTableScreen(serverUrl: serverUrl, options: options, joinMode: joinMode, roomId: roomId);
    case 'baloot':
      return BalootTableScreen(serverUrl: serverUrl, options: options, joinMode: joinMode, roomId: roomId);
    case 'tarneeb61':
      return Tarneeb61TableScreen(serverUrl: serverUrl, options: options, joinMode: joinMode, roomId: roomId);
    default:
      return TableScreen(serverUrl: serverUrl, options: options, joinMode: joinMode, roomId: roomId);
  }
}
