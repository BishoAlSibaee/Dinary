/// Dart mirror of Tarneeb61View / Tarneeb61PlayedCard / Tarneeb61DealScore in
/// shared/src/tarneeb61.ts. Sent personalised per player over the
/// "tarneeb61_state" message - `myHand`/`myLegalMoves`/`myTurnToBid`/
/// `myTurnToNameTrump` are the only fields that differ between recipients.
library;

import 'playing_card.dart';

class Tarneeb61PlayedCard {
  const Tarneeb61PlayedCard({required this.seat, required this.card});

  factory Tarneeb61PlayedCard.fromJson(Map<String, Object?> j) => Tarneeb61PlayedCard(
        seat: (j['seat'] as num).toInt(),
        card: PlayingCard.fromJson((j['card'] as Map).cast<String, Object?>()),
      );

  final int seat;
  final PlayingCard card;
}

/// A finished deal's score breakdown, for display between hands.
class Tarneeb61DealScore {
  const Tarneeb61DealScore({required this.team0Points, required this.team1Points});

  factory Tarneeb61DealScore.fromJson(Map<String, Object?> j) =>
      Tarneeb61DealScore(team0Points: (j['team0Points'] as num).toInt(), team1Points: (j['team1Points'] as num).toInt());

  final int team0Points;
  final int team1Points;
}

class Tarneeb61View {
  const Tarneeb61View({
    required this.phase,
    required this.dealer,
    required this.biddingOrder,
    required this.passed,
    required this.highestBid,
    required this.highestBidder,
    required this.nextToBid,
    required this.bidderSeat,
    required this.contract,
    required this.trumpSuit,
    required this.currentTrick,
    required this.turnToPlay,
    required this.tricksWonBySeat,
    required this.scores,
    required this.matchWinner,
    required this.lastDealResult,
    required this.mySeat,
    required this.myHand,
    required this.myLegalMoves,
    required this.myTurnToBid,
    required this.myTurnToNameTrump,
  });

  factory Tarneeb61View.fromJson(Map<String, Object?> j) {
    Map<int, int> intMap(String key) =>
        (j[key] as Map).map((k, v) => MapEntry(int.parse(k as String), (v as num).toInt()));
    Map<int, bool> boolMap(String key) => (j[key] as Map).map((k, v) => MapEntry(int.parse(k as String), v as bool));

    return Tarneeb61View(
      phase: j['phase'] as String,
      dealer: (j['dealer'] as num).toInt(),
      biddingOrder: (j['biddingOrder'] as List).map((e) => (e as num).toInt()).toList(),
      passed: boolMap('passed'),
      highestBid: (j['highestBid'] as num).toInt(),
      highestBidder: (j['highestBidder'] as num?)?.toInt(),
      nextToBid: (j['nextToBid'] as num?)?.toInt(),
      bidderSeat: (j['bidderSeat'] as num?)?.toInt(),
      contract: (j['contract'] as num?)?.toInt(),
      trumpSuit: j['trumpSuit'] != null ? suitFromJson(j['trumpSuit'] as String) : null,
      currentTrick:
          (j['currentTrick'] as List).map((e) => Tarneeb61PlayedCard.fromJson((e as Map).cast<String, Object?>())).toList(),
      turnToPlay: (j['turnToPlay'] as num?)?.toInt(),
      tricksWonBySeat: intMap('tricksWonBySeat'),
      scores: intMap('scores'),
      matchWinner: (j['matchWinner'] as num?)?.toInt(),
      lastDealResult:
          j['lastDealResult'] != null ? Tarneeb61DealScore.fromJson((j['lastDealResult'] as Map).cast<String, Object?>()) : null,
      mySeat: (j['mySeat'] as num).toInt(),
      myHand: (j['myHand'] as List).map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>())).toList(),
      myLegalMoves: (j['myLegalMoves'] as List).map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>())).toList(),
      myTurnToBid: j['myTurnToBid'] as bool,
      myTurnToNameTrump: j['myTurnToNameTrump'] as bool,
    );
  }

  final String phase;
  final int dealer;
  final List<int> biddingOrder;
  /// Seats that have permanently exited this deal's auction.
  final Map<int, bool> passed;
  /// 0 until someone has bid.
  final int highestBid;
  final int? highestBidder;
  final int? nextToBid;
  /// The sole remaining bidder once the auction ends - names trump next, then leads the first trick.
  final int? bidderSeat;
  /// The winning bid (7-13). Null until the auction ends.
  final int? contract;
  final Suit? trumpSuit;
  final List<Tarneeb61PlayedCard> currentTrick;
  final int? turnToPlay;
  final Map<int, int> tricksWonBySeat;
  /// Cumulative match score, keyed by team (0/1) - first to 61 wins.
  final Map<int, int> scores;
  final int? matchWinner;
  final Tarneeb61DealScore? lastDealResult;
  final int mySeat;
  final List<PlayingCard> myHand;
  final List<PlayingCard> myLegalMoves;
  final bool myTurnToBid;
  final bool myTurnToNameTrump;

  bool get isMyPlayTurn => phase == 'playing' && turnToPlay == mySeat;
  int get myTeam => mySeat % 2;
  int? get bidderTeam => bidderSeat == null ? null : bidderSeat! % 2;

  /// Score for [seat]'s team.
  int scoreFor(int seat) => scores[seat % 2] ?? 0;
}
