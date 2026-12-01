/// Dart mirror of TrixView / TrixPlayedCard / TrixSuitBounds in
/// shared/src/trix.ts. Sent personalised per player over the "trix_state"
/// message - `myHand` is the only field that differs between recipients.
library;

import 'playing_card.dart';

const trixGameTypes = ["lawtoosh", "diamonds", "queens", "kingOfHearts", "trex"];

class TrixPlayedCard {
  const TrixPlayedCard({required this.seat, required this.card});

  factory TrixPlayedCard.fromJson(Map<String, Object?> j) => TrixPlayedCard(
        seat: (j['seat'] as num).toInt(),
        card: PlayingCard.fromJson((j['card'] as Map).cast<String, Object?>()),
      );

  final int seat;
  final PlayingCard card;
}

/// Lowest/highest rank currently open for a suit in Trex; absent = not started.
class TrixSuitBounds {
  const TrixSuitBounds({required this.low, required this.high});

  factory TrixSuitBounds.fromJson(Map<String, Object?> j) =>
      TrixSuitBounds(low: (j['low'] as num).toInt(), high: (j['high'] as num).toInt());

  final int low;
  final int high;
}

class TrixView {
  const TrixView({
    required this.phase,
    required this.currentChooser,
    required this.remainingGames,
    required this.currentGame,
    required this.turnToPlay,
    required this.currentTrick,
    required this.trexBounds,
    required this.trexFinishOrder,
    required this.blocksCompleted,
    required this.partnership,
    required this.scores,
    required this.winner,
    required this.mySeat,
    required this.myHand,
    required this.myLegalMoves,
  });

  factory TrixView.fromJson(Map<String, Object?> j) => TrixView(
        phase: j['phase'] as String,
        currentChooser: (j['currentChooser'] as num).toInt(),
        remainingGames: (j['remainingGames'] as List).cast<String>(),
        currentGame: j['currentGame'] as String?,
        turnToPlay: (j['turnToPlay'] as num?)?.toInt(),
        currentTrick: (j['currentTrick'] as List)
            .map((e) => TrixPlayedCard.fromJson((e as Map).cast<String, Object?>()))
            .toList(),
        trexBounds: (j['trexBounds'] as Map).map(
          (key, value) => MapEntry(key as String, TrixSuitBounds.fromJson((value as Map).cast<String, Object?>())),
        ),
        trexFinishOrder: (j['trexFinishOrder'] as List).map((e) => (e as num).toInt()).toList(),
        blocksCompleted: (j['blocksCompleted'] as num).toInt(),
        partnership: j['partnership'] as bool,
        scores: (j['scores'] as Map).map((key, value) => MapEntry(int.parse(key as String), (value as num).toInt())),
        winner: (j['winner'] as List?)?.map((e) => (e as num).toInt()).toList(),
        mySeat: (j['mySeat'] as num).toInt(),
        myHand: (j['myHand'] as List).map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>())).toList(),
        myLegalMoves: (j['myLegalMoves'] as List)
            .map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>()))
            .toList(),
      );

  final String phase;
  final int currentChooser;
  final List<String> remainingGames;
  final String? currentGame;
  final int? turnToPlay;
  final List<TrixPlayedCard> currentTrick;
  final Map<String, TrixSuitBounds> trexBounds;
  final List<int> trexFinishOrder;
  final int blocksCompleted;
  /// True: partners (seats 0+2, 1+3) share a score. False: every seat is independent.
  final bool partnership;
  /// Always per-seat; sum by team (partnership) or read directly (solo) for display.
  final Map<int, int> scores;
  /// The winning seat(s): both partners if [partnership], one seat solo. Null = tie.
  final List<int>? winner;
  final int mySeat;
  final List<PlayingCard> myHand;
  final List<PlayingCard> myLegalMoves;

  bool get isMyChoiceTurn => phase == 'choosing' && currentChooser == mySeat;
  bool get isMyPlayTurn => phase == 'playing' && turnToPlay == mySeat;
  bool get isTrex => currentGame == 'trex';

  /// Score for [seat]'s side: the team total if [partnership], else just their own.
  int scoreFor(int seat) => partnership ? scores[seat]! + scores[(seat + 2) % 4]! : scores[seat]!;
}
