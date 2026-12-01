import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/playing_card.dart';
import '../models/table_view.dart';
import '../models/trix_view.dart';
import '../theme/app_theme.dart';
import 'card_widget.dart';

/// Bottom control panel for an in-progress Trix hand: game-choice buttons,
/// the playable hand (plus a Pass button in Trex), or a hand/match summary -
/// whichever fits `view.phase`.
class TrixPanel extends StatelessWidget {
  const TrixPanel({
    super.key,
    required this.view,
    required this.seats,
    required this.onChoose,
    required this.onPlayCard,
    required this.onPass,
  });

  final TrixView view;
  final List<SeatView> seats;
  final ValueChanged<String> onChoose;
  final ValueChanged<PlayingCard> onPlayCard;
  final VoidCallback onPass;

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
            'choosing' => _ChoosingControls(view: view, onChoose: onChoose),
            'hand_over' => _HandOverSummary(),
            'match_over' => _MatchOverBanner(view: view, seats: seats),
            _ => const SizedBox.shrink(),
          },
          // Always reserved (even once the hand is empty) so the felt above
          // doesn't suddenly grow into this space when the last card is played.
          _HandRow(view: view, onPlayCard: onPlayCard, onPass: onPass),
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
      decoration: BoxDecoration(
        color: gold ? AppColors.gold : AppColors.surfaceHigh,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        text,
        style: TextStyle(color: gold ? AppColors.onGold : AppColors.textMuted, fontWeight: FontWeight.bold, fontSize: 13),
      ),
    );
  }
}

class _ChoosingControls extends StatelessWidget {
  const _ChoosingControls({required this.view, required this.onChoose});

  final TrixView view;
  final ValueChanged<String> onChoose;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    if (!view.isMyChoiceTurn) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: _StatusPill(text: d.ui('table.choosing_game')),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(d.ui('table.your_turn_to_choose'), style: AppTheme.heading(fontSize: 16, color: AppColors.gold)),
          const SizedBox(height: 10),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 10,
            runSpacing: 10,
            children: [for (final game in view.remainingGames) _GameChip(game: game, onTap: () => onChoose(game))],
          ),
        ],
      ),
    );
  }
}

class _GameChip extends StatelessWidget {
  const _GameChip({required this.game, required this.onTap});

  final String game;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Material(
      color: AppColors.gold,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: AppColors.goldLight, width: 2),
      ),
      elevation: 3,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Text(
            d.ui('table.game.$game'),
            style: const TextStyle(color: AppColors.onGold, fontWeight: FontWeight.bold, fontSize: 15),
          ),
        ),
      ),
    );
  }
}

class _HandRow extends StatelessWidget {
  const _HandRow({required this.view, required this.onPlayCard, required this.onPass});

  final TrixView view;
  final ValueChanged<PlayingCard> onPlayCard;
  final VoidCallback onPass;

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
    final mustPass = isPlaying && view.isMyPlayTurn && view.isTrex && view.myLegalMoves.isEmpty;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (isPlaying)
          mustPass
              ? Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: FilledButton.icon(onPressed: onPass, icon: const Icon(Icons.block), label: Text(d.ui('table.pass'))),
                )
              : _StatusPill(text: d.ui(view.isMyPlayTurn ? 'table.your_turn_to_play' : 'table.waiting_turn'), gold: view.isMyPlayTurn),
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
  const _MatchOverBanner({required this.view, required this.seats});

  final TrixView view;
  final List<SeatView> seats;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final winner = view.winner;
    final String text;
    if (winner == null) {
      text = d.ui('table.tie');
    } else if (view.partnership) {
      text = '${d.ui('table.team', {'team': (winner.first % 2) + 1})} ${d.ui('table.won')}';
    } else {
      final name = seats.firstWhere((s) => s.seat == winner.first, orElse: () => seats.first).name;
      text = '$name ${d.ui('table.won')}';
    }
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
