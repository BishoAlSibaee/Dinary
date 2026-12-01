import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/baloot_view.dart';
import '../models/playing_card.dart';
import '../models/table_view.dart';
import '../theme/app_theme.dart';
import 'card_widget.dart';

/// Bottom control panel for an in-progress Baloot deal: bidding-call
/// buttons (with a suit picker for a round-2 Hokum call), the playable hand,
/// or a deal/match summary - whichever fits `view.phase`.
class BalootPanel extends StatelessWidget {
  const BalootPanel({
    super.key,
    required this.view,
    required this.seats,
    required this.onBid,
    required this.onDoublingCall,
    required this.onPlayCard,
  });

  final BalootView view;
  final List<SeatView> seats;
  final void Function(String call, {Suit? suit}) onBid;
  final void Function(String call, {bool locked}) onDoublingCall;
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
            'doubling' => _DoublingControls(view: view, onDoublingCall: onDoublingCall),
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

  final BalootView view;
  final void Function(String call, {Suit? suit}) onBid;

  Future<void> _handleTap(BuildContext context, String call) async {
    if (call != 'hokum' || view.biddingRound == 1) {
      onBid(call);
      return;
    }
    // Round 2 Hokum lets the buyer name any suit - round 1 always uses the exposed card's.
    final suit = await _pickSuit(context);
    if (suit != null) onBid(call, suit: suit);
  }

  Future<Suit?> _pickSuit(BuildContext context) {
    final d = DialectScope.of(context);
    return showModalBottomSheet<Suit>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(padding: const EdgeInsets.all(12), child: Text(d.ui('table.choose_trump_suit'), style: Theme.of(sheetContext).textTheme.titleMedium)),
          for (final s in Suit.values)
            ListTile(
              leading: Text(suitSymbol(s), style: TextStyle(fontSize: 26, color: suitIsRed(s) ? AppColors.cardInkRed : AppColors.textPrimary)),
              title: Text(d.suit(s.name)),
              onTap: () => Navigator.of(sheetContext).pop(s),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    if (!view.isMyBidTurn) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: _StatusPill(text: d.ui(view.biddingRound == 2 ? 'table.bidding_round_2' : 'table.bidding_in_progress')),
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
            children: [for (final call in view.myLegalCalls) _CallChip(dialectKey: 'table.call.$call', onTap: () => _handleTap(context, call))],
          ),
        ],
      ),
    );
  }
}

class _CallChip extends StatelessWidget {
  const _CallChip({required this.dialectKey, required this.onTap});

  /// Full dialect `ui` key for this chip's label (e.g. "table.call.pass" or "table.doubling.double").
  final String dialectKey;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Material(
      color: AppColors.gold,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: AppColors.goldLight, width: 2)),
      elevation: 3,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Text(d.ui(dialectKey), style: const TextStyle(color: AppColors.onGold, fontWeight: FontWeight.bold, fontSize: 15)),
        ),
      ),
    );
  }
}

class _DoublingControls extends StatelessWidget {
  const _DoublingControls({required this.view, required this.onDoublingCall});

  final BalootView view;
  final void Function(String call, {bool locked}) onDoublingCall;

  Future<void> _handleTap(BuildContext context, String call) async {
    // Locked/Open only matters for a Hokum double/four call (see RULES.md) - Triple/Gahwa are
    // always open, and Sun/Ashkal's single Double call has no trump to lock in the first place.
    if (view.contract != 'hokum' || (call != 'double' && call != 'four')) {
      onDoublingCall(call);
      return;
    }
    final locked = await _pickLockedOrOpen(context);
    if (locked != null) onDoublingCall(call, locked: locked);
  }

  Future<bool?> _pickLockedOrOpen(BuildContext context) {
    final d = DialectScope.of(context);
    return showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(padding: const EdgeInsets.all(12), child: Text(d.ui('table.choose_locked_or_open'), style: Theme.of(sheetContext).textTheme.titleMedium)),
          ListTile(title: Text(d.ui('table.doubling.locked')), onTap: () => Navigator.of(sheetContext).pop(true)),
          ListTile(title: Text(d.ui('table.doubling.open')), onTap: () => Navigator.of(sheetContext).pop(false)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _StatusPill(text: d.ui('table.current_multiplier', {'value': view.multiplier}), gold: true),
          if (!view.isMyDoublingTurn)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: _StatusPill(text: d.ui('table.doubling_in_progress')),
            )
          else ...[
            const SizedBox(height: 10),
            Text(d.ui('table.your_turn_to_double'), style: AppTheme.heading(fontSize: 16, color: AppColors.gold)),
            const SizedBox(height: 10),
            Wrap(
              alignment: WrapAlignment.center,
              spacing: 10,
              runSpacing: 10,
              children: [
                for (final call in view.myLegalDoublingCalls)
                  _CallChip(dialectKey: 'table.doubling.$call', onTap: () => _handleTap(context, call)),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _HandRow extends StatelessWidget {
  const _HandRow({required this.view, required this.onPlayCard});

  final BalootView view;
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

  final BalootView view;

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
