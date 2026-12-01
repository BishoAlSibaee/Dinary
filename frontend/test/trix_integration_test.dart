// End-to-end check of the Trix protocol (choosing, trick play, Trex, scoring)
// against a running server. Start the server first (`npm run dev`), then run:
//   flutter test test/trix_integration_test.dart --dart-define=DINARI_SERVER=http://localhost:2567
import 'package:dinari/models/trix_view.dart';
import 'package:dinari/net/colyseus_client.dart';
import 'package:dinari/net/message_types.dart' as msg;
import 'package:flutter_test/flutter_test.dart';

const server = String.fromEnvironment('DINARI_SERVER');

/// Polls until `check` passes (game state arrives asynchronously; bot moves
/// run on real server-side timers, so this needs a generous timeout).
Future<void> waitFor(bool Function() check, {Duration timeout = const Duration(seconds: 20)}) async {
  final deadline = DateTime.now().add(timeout);
  while (!check()) {
    if (DateTime.now().isAfter(deadline)) throw Exception('waitFor timed out');
    await Future<void>.delayed(const Duration(milliseconds: 25));
  }
}

void main() {
  test(
    'solo table: deal -> choose a game -> play (or pass) a full hand -> scored',
    () async {
      final room = await ColyseusClient(server).create('table', {
        'game': 'trix',
        'mode': 'solo_bots',
        'name': 'تجربة',
      });

      TrixView? latest;
      room.onMessage(msg.ServerMessage.trixState, (m) => latest = TrixView.fromJson((m as Map).cast()));

      // The human always lands on seat 0 in solo mode. Whoever holds the real
      // (shuffled) 7 of hearts becomes the first chooser - could be a bot.
      await waitFor(() => latest != null && latest!.myHand.length == 13);
      expect(latest!.phase, 'choosing');
      expect(latest!.remainingGames, hasLength(5));
      expect([0, 1, 2, 3], contains(latest!.currentChooser));

      // Drive the hand to completion: choose (if it's our turn), or play/pass
      // on our own turn; bots handle everything else themselves.
      while (latest!.phase == 'choosing' || latest!.phase == 'playing') {
        if (latest!.phase == 'choosing' && latest!.currentChooser == 0) {
          room.send(msg.ClientMessage.chooseGame, latest!.remainingGames.first);
        } else if (latest!.phase == 'playing' && latest!.turnToPlay == 0) {
          if (latest!.myLegalMoves.isEmpty) {
            room.send(msg.ClientMessage.pass);
          } else {
            room.send(msg.ClientMessage.playCard, latest!.myLegalMoves.first.id);
          }
        }
        await Future<void>.delayed(const Duration(milliseconds: 25));
      }

      expect(['hand_over', 'match_over'], contains(latest!.phase));
      // بنات/ختيار الكبا end the instant their defining card(s) are captured,
      // so cards can legitimately remain unplayed there.
      if (!['queens', 'kingOfHearts'].contains(latest!.currentGame)) {
        expect(latest!.myHand, isEmpty);
      }
      expect(latest!.scores.values.any((s) => s != 0), isTrue);

      await room.leave();
    },
    timeout: const Timeout(Duration(seconds: 120)),
    skip: server.isEmpty ? 'set --dart-define=DINARI_SERVER to run' : null,
  );
}
