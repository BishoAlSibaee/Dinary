// End-to-end check of the Dart Colyseus client against a running server.
// Start the server first (`npm run dev` in the repo root), then run:
//   flutter test test/colyseus_integration_test.dart --dart-define=DINARI_SERVER=http://localhost:2567
import 'dart:async';

import 'package:dinari/models/table_view.dart';
import 'package:dinari/net/colyseus_client.dart';
import 'package:flutter_test/flutter_test.dart';

const server = String.fromEnvironment('DINARI_SERVER');

Future<T> firstOf<T>(ColyseusRoom room, String type, T Function(Map<String, Object?>) parse) {
  final c = Completer<T>();
  room.onMessage(type, (m) {
    if (!c.isCompleted) c.complete(parse((m as Map).cast<String, Object?>()));
  });
  return c.future.timeout(const Duration(seconds: 5));
}

void main() {
  test('solo room: joins, gets a table view with 3 bots, receives events', () async {
    final room = await ColyseusClient(server).create('table', {
      'mode': 'solo_bots',
      'partnership': true,
      'name': 'تجربة',
    });
    final view = await firstOf(room, 'table', TableView.fromJson);
    final event = await firstOf(room, 'event', GameEvent.fromJson);

    expect(view.mySeat, 0);
    expect(view.isReady, isTrue);
    expect(view.seats.where((s) => s.isBot).length, 3);
    expect(view.seats[0].name, 'تجربة');
    expect(event.key, 'event.player_joined');

    // Round trip client -> server: request_table must produce another view.
    final again = Completer<void>();
    room.onMessage('table', (_) {
      if (!again.isCompleted) again.complete();
    });
    room.send('request_table');
    await again.future.timeout(const Duration(seconds: 5));

    await room.leave();
    expect(room.isConnected, isFalse);
  }, skip: server.isEmpty ? 'set --dart-define=DINARI_SERVER to run' : null);

  // Friends/random rooms now require a verified Firebase phone-auth idToken
  // (solo_bots is exempt - see TableRoom.onAuth). A real token needs an
  // actual OTP round-trip, which this suite can't fake, so this only checks
  // the rejection path end-to-end; the full "fills up and becomes ready"
  // flow is covered server-side in backend/test/TableRoom.test.ts with a
  // stubbed verifier.
  test('friends room: rejects a join with no idToken', () async {
    final client = ColyseusClient(server);
    await expectLater(
      client.create('table', {'mode': 'friends', 'name': 'p0'}),
      throwsA(isA<MatchMakeException>()),
    );
  }, skip: server.isEmpty ? 'set --dart-define=DINARI_SERVER to run' : null);
}
