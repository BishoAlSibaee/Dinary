import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/playing_card.dart';
import '../models/tarneeb41_view.dart';
import '../theme/app_theme.dart';
import 'card_widget.dart';

/// Bottom control panel for an in-progress Tarneeb 41 hand.
///
/// The player's hand is shown throughout bidding and play - not just once
/// play starts - since the bid you choose has to be based on your own cards.
/// It's read-only (not tappable) during bidding.
class Tarneeb41Panel extends StatelessWidget {
  const Tarneeb41Panel({super.key, required this.view, required this.onBid, required this.onPlayCard});

  final Tarneeb41View view;
  final ValueChanged<int> onBid;
  final ValueChanged<PlayingCard> onPlayCard;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surface,
        border: const Border(top: BorderSide(color: AppColors.rimLight, width: 2)),
        boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 10, offset: Offset(0, -3))],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          switch (view.phase) {
            'bidding' => _BiddingControls(view: view, onBid: onBid),
            'hand_over' => _HandOverSummary(view: view),
            'match_over' => _MatchOverBanner(view: view),
            _ => const SizedBox.shrink(),
          },
          // Always reserved (even once the hand is empty) so the felt above
          // doesn't suddenly grow into this space when the last card is played.
          _HandRow(view: view, onPlayCard: onPlayCard),
        ],
      ),
    );
  }
}

/// A small centred pill used for turn/status banners.
class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.text, this.gold = false});

  final String text;
  final bool gold;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      decoration: BoxDecoration(
        color: gold ? AppColors.gold : AppColors.surfaceHigh,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        text,
        style: TextStyle(
          color: gold ? AppColors.onGold : AppColors.textMuted,
          fontWeight: FontWeight.bold,
          fontSize: 13,
        ),
      ),
    );
  }
}

class _BiddingControls extends StatelessWidget {
  const _BiddingControls({required this.view, required this.onBid});

  final Tarneeb41View view;
  final ValueChanged<int> onBid;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    if (!view.isMyBidTurn) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: _StatusPill(text: d.ui('table.waiting_turn')),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(d.ui('table.your_turn_to_bid'), style: AppTheme.heading(fontSize: 16, color: AppColors.gold)),
          const SizedBox(height: 10),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 10,
            runSpacing: 10,
            children: [for (var bid = 2; bid <= 10; bid++) _BidChip(value: bid, onTap: () => onBid(bid))],
          ),
        ],
      ),
    );
  }
}

/// A round, poker-chip-styled bid button.
class _BidChip extends StatelessWidget {
  const _BidChip({required this.value, required this.onTap});

  final int value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.gold,
      shape: const CircleBorder(side: BorderSide(color: AppColors.goldLight, width: 2)),
      elevation: 3,
      child: InkWell(
        onTap: onTap,
        customBorder: const CircleBorder(),
        child: SizedBox(
          width: 46,
          height: 46,
          child: Center(
            child: Text('$value', style: const TextStyle(color: AppColors.onGold, fontWeight: FontWeight.bold, fontSize: 17)),
          ),
        ),
      ),
    );
  }
}

class _HandRow extends StatelessWidget {
  const _HandRow({required this.view, required this.onPlayCard});

  final Tarneeb41View view;
  final ValueChanged<PlayingCard> onPlayCard;

  static const _cardWidth = 46.0;
  static const _cardHeight = 64.0;
  static const _overlap = 20.0;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final isPlaying = view.phase == 'playing';
    final legal = view.myLegalMoves.toSet();
    final cards = sortedForDisplay(view.myHand);
    final fanWidth = cards.isEmpty ? 0.0 : _cardWidth + (cards.length - 1) * (_cardWidth - _overlap);

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (isPlaying)
          _StatusPill(text: d.ui(view.isMyPlayTurn ? 'table.your_turn_to_play' : 'table.waiting_turn'), gold: view.isMyPlayTurn),
        SizedBox(
          height: 84,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            child: SizedBox(
              width: fanWidth,
              height: _cardHeight,
              // Cards fan out with a slight overlap, like a real held hand,
              // instead of sitting flat with gaps between them. Explicit
              // positions (rather than negative list-item spacing) keep every
              // card's layout independent and guaranteed visible.
              child: Stack(
                children: [
                  for (var i = 0; i < cards.length; i++)
                    PositionedDirectional(
                      start: i * (_cardWidth - _overlap),
                      child: CardWidget(
                        card: cards[i],
                        // Outside the playing phase the hand is shown for reference only
                        // (e.g. deciding a bid), so every card looks normal, none tappable.
                        enabled: !isPlaying || (view.isMyPlayTurn && legal.contains(cards[i])),
                        onTap: isPlaying && view.isMyPlayTurn && legal.contains(cards[i])
                            ? () => onPlayCard(cards[i])
                            : null,
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _HandOverSummary extends StatelessWidget {
  const _HandOverSummary({required this.view});

  final Tarneeb41View view;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(d.ui('table.hand_over_title'), style: AppTheme.heading(fontSize: 17, color: AppColors.gold)),
          const SizedBox(height: 4),
          Text(d.ui('table.continuing'), style: const TextStyle(color: AppColors.textMuted)),
        ],
      ),
    );
  }
}

class _MatchOverBanner extends StatelessWidget {
  const _MatchOverBanner({required this.view});

  final Tarneeb41View view;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Text(d.ui('table.match_over_title'), style: AppTheme.heading(fontSize: 24, color: AppColors.gold)),
    );
  }
}
