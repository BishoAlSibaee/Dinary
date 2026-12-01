/// Dart mirror of Tarneeb41View / Tarneeb41SeatSummary / Tarneeb41PlayedCard
/// in shared/src/tarneeb41.ts. Sent personalised per player over the "hand"
/// message - `myHand` is the only field that differs between recipients.
library;

import 'playing_card.dart';

class SeatSummary {
  const SeatSummary({required this.seat, required this.bid, required this.tricksWon, required this.score});

  factory SeatSummary.fromJson(Map<String, Object?> j) => SeatSummary(
        seat: (j['seat'] as num).toInt(),
        bid: (j['bid'] as num?)?.toInt(),
        tricksWon: (j['tricksWon'] as num).toInt(),
        score: (j['score'] as num).toInt(),
      );

  final int seat;
  final int? bid;
  final int tricksWon;
  final int score;
}

class PlayedCard {
  const PlayedCard({required this.seat, required this.card});

  factory PlayedCard.fromJson(Map<String, Object?> j) => PlayedCard(
        seat: (j['seat'] as num).toInt(),
        card: PlayingCard.fromJson((j['card'] as Map).cast<String, Object?>()),
      );

  final int seat;
  final PlayingCard card;
}

class Tarneeb41View {
  const Tarneeb41View({
    required this.phase,
    required this.dealer,
    required this.trump,
    required this.revealedCard,
    required this.nextToBid,
    required this.turnToPlay,
    required this.currentTrick,
    required this.seats,
    required this.winThreshold,
    required this.winner,
    required this.mySeat,
    required this.myHand,
    required this.myLegalMoves,
  });

  factory Tarneeb41View.fromJson(Map<String, Object?> j) => Tarneeb41View(
        phase: j['phase'] as String,
        dealer: (j['dealer'] as num).toInt(),
        trump: j['trump'] as String?,
        revealedCard: j['revealedCard'] == null
            ? null
            : PlayingCard.fromJson((j['revealedCard'] as Map).cast<String, Object?>()),
        nextToBid: (j['nextToBid'] as num?)?.toInt(),
        turnToPlay: (j['turnToPlay'] as num?)?.toInt(),
        currentTrick: (j['currentTrick'] as List)
            .map((e) => PlayedCard.fromJson((e as Map).cast<String, Object?>()))
            .toList(),
        seats: (j['seats'] as List).map((e) => SeatSummary.fromJson((e as Map).cast<String, Object?>())).toList(),
        winThreshold: (j['winThreshold'] as num).toInt(),
        winner: (j['winner'] as num?)?.toInt(),
        mySeat: (j['mySeat'] as num).toInt(),
        myHand: (j['myHand'] as List).map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>())).toList(),
        myLegalMoves: (j['myLegalMoves'] as List)
            .map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>()))
            .toList(),
      );

  final String phase;
  final int dealer;
  final String? trump;
  final PlayingCard? revealedCard;
  final int? nextToBid;
  final int? turnToPlay;
  final List<PlayedCard> currentTrick;
  final List<SeatSummary> seats;
  final int winThreshold;
  final int? winner;
  final int mySeat;
  final List<PlayingCard> myHand;
  final List<PlayingCard> myLegalMoves;

  bool get isMyBidTurn => phase == 'bidding' && nextToBid == mySeat;
  bool get isMyPlayTurn => phase == 'playing' && turnToPlay == mySeat;

  SeatSummary seatSummary(int seat) => seats.firstWhere((s) => s.seat == seat);
}
