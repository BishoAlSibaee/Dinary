import 'package:flutter/foundation.dart';

/// Room name registered on the server (TABLE_ROOM in /shared/src/table.ts).
const tableRoomName = 'table';

/// Default game server URL for local development. Override at build time with
/// `--dart-define=DINARI_SERVER=https://...`.
String defaultServerUrl() {
  const fromEnv = String.fromEnvironment('DINARI_SERVER');
  if (fromEnv.isNotEmpty) return fromEnv;
  // The Android emulator reaches the host machine through 10.0.2.2.
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
    return 'http://10.0.2.2:2567';
  }
  return 'http://localhost:2567';
}
