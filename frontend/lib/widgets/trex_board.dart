import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/playing_card.dart';
import '../models/trix_view.dart';
import '../theme/app_theme.dart';
import 'card_widget.dart';

/// The Trex sub-game board: one row per suit, showing the actual cards
/// played so far as a stacked/overlapping sequence - lowest to highest, the
/// Jack somewhere in the middle - so only each covered card's corner index
/// peeks out, like they'd look laid out for real on a table.
class TrexBoard extends StatelessWidget {
  const TrexBoard({super.key, required this.view});

  final TrixView view;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.25),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [for (final suit in Suit.values) _SuitStack(suit: suit, bounds: view.trexBounds[suit.name], d: d)],
      ),
    );
  }
}

class _SuitStack extends StatelessWidget {
  const _SuitStack({required this.suit, required this.bounds, required this.d});

  final Suit suit;
  final TrixSuitBounds? bounds;
  final Dialect d;

  static const _cardWidth = 34.0;
  static const _cardHeight = 48.0;
  static const _overlap = 20.0;
  static const _step = _cardWidth - _overlap;

  @override
  Widget build(BuildContext context) {
    final ink = suitIsRed(suit) ? AppColors.cardInkRed : AppColors.textPrimary;
    final b = bounds;
    final ranks = b == null ? const <int>[] : [for (var r = b.low; r <= b.high; r++) r];
    final width = ranks.isEmpty ? 0.0 : _cardWidth + (ranks.length - 1) * _step;

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Text(suitSymbol(suit), style: TextStyle(color: ink, fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(width: 6),
          SizedBox(width: 56, child: Text(d.suit(suit.name), style: const TextStyle(color: AppColors.textMuted, fontSize: 12))),
          const SizedBox(width: 6),
          Expanded(
            child: ranks.isEmpty
                ? Text(d.ui('table.not_opened'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12))
                : SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: SizedBox(
                      width: width,
                      height: _cardHeight,
                      child: Stack(
                        children: [
                          for (var i = 0; i < ranks.length; i++)
                            PositionedDirectional(
                              start: i * _step,
                              child: SizedBox(
                                width: _cardWidth,
                                height: _cardHeight,
                                child: FittedBox(
                                  alignment: AlignmentDirectional.topStart,
                                  child: CardWidget(card: PlayingCard(suit, ranks[i])),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}
