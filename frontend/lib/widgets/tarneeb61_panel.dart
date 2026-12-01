import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/playing_card.dart';
import '../models/tarneeb61_view.dart';
import '../theme/app_theme.dart';
import 'card_widget.dart';

/// Bottom control panel for an in-progress Tarneeb 61 deal: the competitive
/// auction (raise-or-pass), the trump picker once the auction's winner must
/// name it, the playable hand, or a deal/match summary - whichever fits
/// `view.phase`.
class Tarneeb61Panel extends StatelessWidget {
  const Tarneeb61Panel({
    super.key,
    required this.view,
    required this.onBid,
    required this.onNameTrump,
    required this.onPlayCard,
  });

  final Tarneeb61View view;
  final void Function(Object bid) onBid;
  final ValueChanged<Suit> onNameTrump;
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
            'naming_trump' => _TrumpControls(view: view, onNameTrump: onNameTrump),
            'hand_over' => const _HandOverSummary(),
            'match_over' => _MatchOverBanner(view: view),
            _ => const SizedBox.shrink(),
          },
          // Always reserved so the felt above doesn't resize once the hand empties.
          _HandRow(view: view, onPlayCard: onPlayCard),
        ],
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.text, this.gold = false});

  final String text;
  final bool gold;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      decoration: BoxDecoration(color: gold ? AppColors.gold : AppColors.surfaceHigh, borderRadius: BorderRadius.circular(20)),
      child: Text(text, style: TextStyle(color: gold ? AppColors.onGold : AppColors.textMuted, fontWeight: FontWeight.bold, fontSize: 13)),
    );
  }
}

class _BiddingControls extends StatelessWidget {
  const _BiddingControls({required this.view, required this.onBid});

  final Tarneeb61View view;
  final void Function(Object bid) onBid;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final highestBidText = view.highestBid == 0 ? d.ui('table.no_bids_yet') : d.ui('table.highest_bid', {'value': view.highestBid});

    if (!view.myTurnToBid) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _StatusPill(text: d.ui('table.bidding_in_progress')),
            const SizedBox(height: 6),
            Text(highestBidText, style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
          ],
        ),
      );
    }

    final minNext = view.highestBid == 0 ? 7 : view.highestBid + 1;
    final choices = [for (var v = minNext; v <= 13; v++) v];

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(d.ui('table.your_turn_to_bid'), style: AppTheme.heading(fontSize: 16, color: AppColors.gold)),
          const SizedBox(height: 4),
          Text(highestBidText, style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
          const SizedBox(height: 10),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 10,
            runSpacing: 10,
            children: [
              _Chip(label: d.ui('table.call.pass'), onTap: () => onBid('pass')),
              for (final v in choices) _Chip(label: '$v', onTap: () => onBid(v)),
            ],
          ),
        ],
      ),
    );
  }
}

class _TrumpControls extends StatelessWidget {
  const _TrumpControls({required this.view, required this.onNameTrump});

  final Tarneeb61View view;
  final ValueChanged<Suit> onNameTrump;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    if (!view.myTurnToNameTrump) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: _StatusPill(text: d.ui('table.naming_trump_in_progress')),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(d.ui('table.your_turn_to_name_trump'), style: AppTheme.heading(fontSize: 16, color: AppColors.gold)),
          const SizedBox(height: 10),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final s in Suit.values)
                _Chip(
                  label: '${suitSymbol(s)} ${d.suit(s.name)}',
                  labelColor: suitIsRed(s) ? AppColors.cardInkRed : AppColors.onGold,
                  onTap: () => onNameTrump(s),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({required this.label, required this.onTap, this.labelColor = AppColors.onGold});

  final String label;
  final VoidCallback onTap;
  final Color labelColor;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.gold,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: AppColors.goldLight, width: 2)),
      elevation: 3,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Text(label, style: TextStyle(color: labelColor, fontWeight: FontWeight.bold, fontSize: 15)),
        ),
      ),
    );
  }
}

class _HandRow extends StatelessWidget {
  const _HandRow({required this.view, required this.onPlayCard});

  final Tarneeb61View view;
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
        if (isPlaying) _StatusPill(text: d.ui(view.isMyPlayTurn ? 'table.your_turn_to_play' : 'table.waiting_turn'), gold: view.isMyPlayTurn),
        SizedBox(
          height: 84,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            child: SizedBox(
              width: fanWidth,
              height: _cardHeight,
              child: Stack(
                children: [
                  for (var i = 0; i < cards.length; i++)
                    PositionedDirectional(
                      start: i * (_cardWidth - _overlap),
                      child: CardWidget(
                        card: cards[i],
                        enabled: !isPlaying || (view.isMyPlayTurn && legal.contains(cards[i])),
                        onTap: isPlaying && view.isMyPlayTurn && legal.contains(cards[i]) ? () => onPlayCard(cards[i]) : null,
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
  const _HandOverSummary();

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

  final Tarneeb61View view;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final text = '${d.ui('table.team', {'team': (view.matchWinner ?? 0) + 1})} ${d.ui('table.won')}';
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(d.ui('table.match_over_title'), style: AppTheme.heading(fontSize: 24, color: AppColors.gold)),
          const SizedBox(height: 6),
          Text(text, style: const TextStyle(color: AppColors.textPrimary, fontSize: 16)),
        ],
      ),
    );
  }
}
