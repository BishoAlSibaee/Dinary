import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/table_view.dart';
import '../models/tarneeb41_view.dart';
import '../theme/app_theme.dart';

/// A player's spot at the table: avatar, name plate, bot/team markers,
/// connection status, and - once a hand is in progress - their bid/tricks
/// and a glowing ring on their turn.
class SeatBadge extends StatelessWidget {
  const SeatBadge({
    super.key,
    required this.seat,
    this.isMe = false,
    this.summary,
    this.isTurn = false,
    this.towardEdge = false,
  });

  final SeatView seat;
  final bool isMe;
  final SeatSummary? summary;
  final bool isTurn;
  /// True for the seat furthest from the local player (the top of the felt):
  /// its name/stats are stacked toward the screen edge instead of toward the
  /// table centre, so they never sit behind the trick card.
  final bool towardEdge;

  static const _teamColors = [AppColors.teamGold, AppColors.teamSapphire];

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final team = seat.team;
    final ringColor = team == null ? AppColors.goldDark : _teamColors[team];

    final String title;
    if (!seat.occupied) {
      title = d.ui('table.empty_seat');
    } else if (isMe) {
      title = '${seat.name} (${d.ui('table.you')})';
    } else {
      title = seat.name;
    }

    final avatar = _Avatar(seat: seat, ringColor: ringColor, isTurn: isTurn);
    final details = [
      _NamePlate(title: title),
      const SizedBox(height: 3),
      if (summary != null)
        _BidTricks(d: d, summary: summary!)
      else if (seat.isBot || team != null)
        Text(
          [
            if (seat.isBot) d.ui('table.bot'),
            if (team != null) d.ui('table.team', {'team': team + 1}),
          ].join(' · '),
          style: const TextStyle(color: AppColors.textMuted, fontSize: 12),
        ),
    ];
    // Normally: avatar, then details, top to bottom (details end up closest
    // to the table centre). For the top seat that's reversed, so the avatar
    // stays the innermost thing and the name/stats hug the screen edge.
    final children = towardEdge
        ? [...details.reversed, const SizedBox(height: 6), avatar]
        : [avatar, const SizedBox(height: 6), ...details];

    return Padding(
      padding: const EdgeInsets.all(10),
      child: Opacity(
        opacity: seat.occupied && seat.connected ? 1 : 0.5,
        child: Column(mainAxisSize: MainAxisSize.min, children: children),
      ),
    );
  }
}

class _Avatar extends StatelessWidget {
  const _Avatar({required this.seat, required this.ringColor, required this.isTurn});

  final SeatView seat;
  final Color ringColor;
  final bool isTurn;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        AnimatedContainer(
          duration: const Duration(milliseconds: 250),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            boxShadow: [
              if (isTurn) const BoxShadow(color: AppColors.gold, blurRadius: 16, spreadRadius: 3),
              const BoxShadow(color: Colors.black54, blurRadius: 6, offset: Offset(0, 2)),
            ],
          ),
          child: CircleAvatar(
            radius: 28,
            backgroundColor: isTurn ? AppColors.gold : ringColor,
            child: CircleAvatar(
              radius: 24,
              backgroundColor: AppColors.tableEdge,
              child: Icon(
                !seat.occupied ? Icons.event_seat_outlined : seat.isBot ? Icons.smart_toy : Icons.account_circle,
                color: AppColors.textPrimary,
              ),
            ),
          ),
        ),
        if (seat.occupied)
          Positioned(
            bottom: 0,
            right: 0,
            child: Container(
              width: 12,
              height: 12,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: seat.connected ? const Color(0xFF3FB950) : AppColors.danger,
                border: Border.all(color: AppColors.background, width: 2),
              ),
            ),
          ),
      ],
    );
  }
}

class _NamePlate extends StatelessWidget {
  const _NamePlate({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        title,
        style: const TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 13),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}

class _BidTricks extends StatelessWidget {
  const _BidTricks({required this.d, required this.summary});

  final Dialect d;
  final SeatSummary summary;

  @override
  Widget build(BuildContext context) {
    // Bid vs. tricks-so-far only - the running total score is shown in a
    // dialog once the hand ends, not pinned next to the seat. The two
    // numbers are bigger and differently coloured so they read at a glance.
    return Text.rich(
      TextSpan(
        style: const TextStyle(color: AppColors.textMuted, fontSize: 12),
        children: [
          TextSpan(text: '${d.ui('table.bid_label')} '),
          TextSpan(
            text: '${summary.bid ?? '-'}',
            style: const TextStyle(color: AppColors.gold, fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const TextSpan(text: '   '),
          TextSpan(text: '${d.ui('table.tricks_label')} '),
          TextSpan(
            text: '${summary.tricksWon}',
            style: const TextStyle(color: AppColors.teamSapphire, fontSize: 16, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}
