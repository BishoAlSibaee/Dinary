// End-to-end check of the Tarneeb 41 protocol (bidding, play, scoring)
// against a running server. Start the server first (`npm run dev`), then run:
//   flutter test test/tarneeb41_integration_test.dart --dart-define=DINARI_SERVER=http://localhost:2567
import 'package:dinari/models/tarneeb41_view.dart';
import 'package:dinari/net/colyseus_client.dart';
import 'package:dinari/net/message_types.dart' as msg;
import 'package:flutter_test/flutter_test.dart';

const server = String.fromEnvironment('DINARI_SERVER');

/// Polls until `check` passes (game state arrives asynchronously; bot moves
/// run on real server-side timers, so this needs a generous timeout).
Future<void> waitFor(bool Function() check, {Duration timeout = const Duration(seconds: 15)}) async {
  final deadline = DateTime.now().add(timeout);
  while (!check()) {
    if (DateTime.now().isAfter(deadline)) throw TimeoutException('waitFor timed out');
    await Future<void>.delayed(const Duration(milliseconds: 25));
  }
}

class TimeoutException implements Exception {
  TimeoutException(this.message);
  final String message;
  @override
  String toString() => 'TimeoutException: $message';
}

void main() {
  test(
    'solo table: deal -> bid -> play a full hand -> scored',
    () async {
      final room = await ColyseusClient(server).create('table', {
        'mode': 'solo_bots',
        'partnership': true,
        'name': 'تجربة',
      });

      Tarneeb41View? latest;
      room.onMessage(msg.ServerMessage.hand, (m) => latest = Tarneeb41View.fromJson((m as Map).cast()));

      // The human always lands on seat 0 in solo mode, and the engine's fixed
      // dealer (seat 0) bids last - so this fires as soon as the deal happens.
      await waitFor(() => latest != null && latest!.myHand.length == 13);
      expect(latest!.phase, 'bidding');
      expect(latest!.dealer, 0);
      expect(latest!.trump, isNotNull);
      expect(latest!.revealedCard, isNotNull);

      // Bots (seats 1-3) bid automatically; wait for our turn.
      await waitFor(() => latest!.nextToBid == 0);
      expect(latest!.seats.where((s) => s.bid != null).length, 3);

      // Bidding 10 guarantees the 4-bid sum reaches 11 no matter what the
      // bots picked (each bot bid is >= 2), so this never triggers a redeal.
      room.send(msg.ClientMessage.placeBid, 10);

      await waitFor(() => latest!.phase == 'playing');
      expect(latest!.seats.every((s) => s.bid != null), isTrue);
      expect(latest!.seats.firstWhere((s) => s.seat == 0).bid, 10);

      // Play the hand to completion: act only on our own turn, let bots run themselves.
      while (latest!.phase == 'playing') {
        if (latest!.turnToPlay == 0) {
          room.send(msg.ClientMessage.playCard, latest!.myLegalMoves.first.id);
        }
        await Future<void>.delayed(const Duration(milliseconds: 25));
      }

      expect(['hand_over', 'match_over'], contains(latest!.phase));
      expect(latest!.seats.fold<int>(0, (sum, s) => sum + s.tricksWon), 13);
      expect(latest!.myHand, isEmpty);

      await room.leave();
    },
    // Generous: when run alongside other integration test files (flutter test
    // runs files concurrently), both share the one backend server's real
    // timers (bot think time, trick pauses), so this needs more headroom
    // than it does running alone.
    timeout: const Timeout(Duration(seconds: 150)),
    skip: server.isEmpty ? 'set --dart-define=DINARI_SERVER to run' : null,
  );
}
