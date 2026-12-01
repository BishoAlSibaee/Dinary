/// Dart mirror of BalootView / BalootPlayedCard / BalootDealScore in
/// shared/src/baloot.ts. Sent personalised per player over the
/// "baloot_state" message - `myHand`/`myLegalMoves`/`myLegalCalls` are the
/// only fields that differ between recipients.
library;

import 'playing_card.dart';

class BalootPlayedCard {
  const BalootPlayedCard({required this.seat, required this.card});

  factory BalootPlayedCard.fromJson(Map<String, Object?> j) => BalootPlayedCard(
        seat: (j['seat'] as num).toInt(),
        card: PlayingCard.fromJson((j['card'] as Map).cast<String, Object?>()),
      );

  final int seat;
  final PlayingCard card;
}

/// A finished deal's score breakdown, for display between hands.
class BalootDealScore {
  const BalootDealScore({required this.team0Points, required this.team1Points, required this.winningTeam});

  factory BalootDealScore.fromJson(Map<String, Object?> j) => BalootDealScore(
        team0Points: (j['team0Points'] as num).toInt(),
        team1Points: (j['team1Points'] as num).toInt(),
        winningTeam: (j['winningTeam'] as num).toInt(),
      );

  final int team0Points;
  final int team1Points;
  /// Which team won this deal's card-point contest - used by Gahwa to end the match immediately.
  final int winningTeam;
}

class BalootView {
  const BalootView({
    required this.phase,
    required this.dealer,
    required this.biddingRound,
    required this.biddingOrder,
    required this.nextToBid,
    required this.calls,
    required this.contract,
    required this.wasAshkal,
    required this.trumpSuit,
    required this.buyerSeat,
    required this.exposedCardRecipient,
    required this.exposedCard,
    required this.multiplier,
    required this.isGahwa,
    required this.isLocked,
    required this.doublingTurn,
    required this.currentTrick,
    required this.turnToPlay,
    required this.tricksWonBySeat,
    required this.teamCardPoints,
    required this.scores,
    required this.matchWinner,
    required this.lastDealResult,
    required this.mySeat,
    required this.myHand,
    required this.myLegalMoves,
    required this.myLegalCalls,
    required this.myLegalDoublingCalls,
  });

  factory BalootView.fromJson(Map<String, Object?> j) {
    Map<int, int> intMap(String key) =>
        (j[key] as Map).map((k, v) => MapEntry(int.parse(k as String), (v as num).toInt()));

    return BalootView(
      phase: j['phase'] as String,
      dealer: (j['dealer'] as num).toInt(),
      biddingRound: (j['biddingRound'] as num).toInt(),
      biddingOrder: (j['biddingOrder'] as List).map((e) => (e as num).toInt()).toList(),
      nextToBid: (j['nextToBid'] as num?)?.toInt(),
      calls: (j['calls'] as Map).map((k, v) => MapEntry(int.parse(k as String), v as String)),
      contract: j['contract'] as String?,
      wasAshkal: j['wasAshkal'] as bool,
      trumpSuit: j['trumpSuit'] != null ? suitFromJson(j['trumpSuit'] as String) : null,
      buyerSeat: (j['buyerSeat'] as num?)?.toInt(),
      exposedCardRecipient: (j['exposedCardRecipient'] as num?)?.toInt(),
      exposedCard: j['exposedCard'] != null ? PlayingCard.fromJson((j['exposedCard'] as Map).cast<String, Object?>()) : null,
      multiplier: (j['multiplier'] as num).toInt(),
      isGahwa: j['isGahwa'] as bool,
      isLocked: j['isLocked'] as bool,
      doublingTurn: (j['doublingTurn'] as num?)?.toInt(),
      currentTrick:
          (j['currentTrick'] as List).map((e) => BalootPlayedCard.fromJson((e as Map).cast<String, Object?>())).toList(),
      turnToPlay: (j['turnToPlay'] as num?)?.toInt(),
      tricksWonBySeat: intMap('tricksWonBySeat'),
      teamCardPoints: intMap('teamCardPoints'),
      scores: intMap('scores'),
      matchWinner: (j['matchWinner'] as num?)?.toInt(),
      lastDealResult: j['lastDealResult'] != null ? BalootDealScore.fromJson((j['lastDealResult'] as Map).cast<String, Object?>()) : null,
      mySeat: (j['mySeat'] as num).toInt(),
      myHand: (j['myHand'] as List).map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>())).toList(),
      myLegalMoves: (j['myLegalMoves'] as List).map((e) => PlayingCard.fromJson((e as Map).cast<String, Object?>())).toList(),
      myLegalCalls: (j['myLegalCalls'] as List).cast<String>(),
      myLegalDoublingCalls: (j['myLegalDoublingCalls'] as List).cast<String>(),
    );
  }

  final String phase;
  final int dealer;
  final int biddingRound;
  final List<int> biddingOrder;
  final int? nextToBid;
  /// Calls made so far in the current bidding round only.
  final Map<int, String> calls;
  final String? contract;
  /// Display-only: the contract was bought via Ashkal rather than a plain Sun call.
  final bool wasAshkal;
  final Suit? trumpSuit;
  final int? buyerSeat;
  /// Who physically holds the exposed card + 2 extra cards (the buyer, except under Ashkal).
  final int? exposedCardRecipient;
  final PlayingCard? exposedCard;
  /// The post-bid doubling window's current multiplier (1 = undoubled).
  final int multiplier;
  /// True once Gahwa has been called - this deal's winner takes the whole match immediately.
  final bool isGahwa;
  /// Only meaningful for a Hokum contract - whether the current Double/Four call declared the hand "locked".
  final bool isLocked;
  /// Which team must call/decline next in the doubling phase - null outside it.
  final int? doublingTurn;
  final List<BalootPlayedCard> currentTrick;
  final int? turnToPlay;
  final Map<int, int> tricksWonBySeat;
  /// Raw card points (tricks only) accumulated so far this deal, keyed by team (0/1).
  final Map<int, int> teamCardPoints;
  /// Cumulative match score, keyed by team (0/1) - first to 152 wins.
  final Map<int, int> scores;
  final int? matchWinner;
  final BalootDealScore? lastDealResult;
  final int mySeat;
  final List<PlayingCard> myHand;
  final List<PlayingCard> myLegalMoves;
  final List<String> myLegalCalls;
  /// Calls (including "decline") legal right now in the doubling phase for my team - empty unless it's my team's turn.
  final List<String> myLegalDoublingCalls;

  bool get isMyBidTurn => phase == 'bidding' && nextToBid == mySeat;
  bool get isMyPlayTurn => phase == 'playing' && turnToPlay == mySeat;
  bool get isMyDoublingTurn => phase == 'doubling' && doublingTurn == myTeam;
  int get myTeam => mySeat % 2;
  int? get buyerTeam => buyerSeat == null ? null : buyerSeat! % 2;

  /// Score for [seat]'s team.
  int scoreFor(int seat) => scores[seat % 2] ?? 0;
}
