/// Dart mirror of the `Card`/`Suit` types in shared/src/cards.ts.
/// Suit ids are the same fixed English keys used everywhere else in the
/// system; only the dialect layer ever turns them into Arabic text.
enum Suit { hearts, spades, diamonds, clubs }

Suit suitFromJson(String s) => Suit.values.byName(s);

String suitSymbol(Suit suit) => switch (suit) {
      Suit.hearts => '♥',
      Suit.diamonds => '♦',
      Suit.spades => '♠',
      Suit.clubs => '♣',
    };

bool suitIsRed(Suit suit) => suit == Suit.hearts || suit == Suit.diamonds;

class PlayingCard {
  const PlayingCard(this.suit, this.rank);

  factory PlayingCard.fromJson(Map<String, Object?> j) =>
      PlayingCard(suitFromJson(j['suit'] as String), (j['rank'] as num).toInt());

  /// 2..10 are numeric; 11=J, 12=Q, 13=K, 14=A (matches shared/src/cards.ts).
  final Suit suit;
  final int rank;

  /// Wire id, e.g. "hearts-14" - matches `cardId()` in shared/src/cards.ts.
  String get id => '${suit.name}-$rank';

  Map<String, Object?> toJson() => {'suit': suit.name, 'rank': rank};

  String get symbol => suitSymbol(suit);

  bool get isRed => suitIsRed(suit);

  String get rankLabel => switch (rank) {
        11 => 'J',
        12 => 'Q',
        13 => 'K',
        14 => 'A',
        _ => '$rank',
      };

  @override
  bool operator ==(Object other) => other is PlayingCard && other.suit == suit && other.rank == rank;

  @override
  int get hashCode => Object.hash(suit, rank);
}

/// Fixed display order for a hand: colors alternate black/red (spades,
/// hearts, clubs, diamonds) so groups of the same suit are easy to scan.
const List<Suit> _handSuitOrder = [Suit.spades, Suit.hearts, Suit.clubs, Suit.diamonds];

/// Groups `cards` by suit (colors alternating black/red) and sorts each
/// group from lowest to highest rank - for display only; wire order and game
/// logic never depend on this.
List<PlayingCard> sortedForDisplay(Iterable<PlayingCard> cards) {
  final sorted = cards.toList()
    ..sort((a, b) {
      final bySuit = _handSuitOrder.indexOf(a.suit).compareTo(_handSuitOrder.indexOf(b.suit));
      return bySuit != 0 ? bySuit : a.rank.compareTo(b.rank);
    });
  return sorted;
}
