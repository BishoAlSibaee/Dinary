import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/table_view.dart';
import '../models/tarneeb41_view.dart';
import '../theme/app_theme.dart';

/// Shown once when a hand ends: the running total score for every seat.
/// Auto-dismissed by the caller once the next hand starts.
class HandScoreDialog extends StatelessWidget {
  const HandScoreDialog({super.key, required this.hand, required this.seats});

  final Tarneeb41View hand;
  final List<SeatView> seats;

  static const _teamColors = [AppColors.teamGold, AppColors.teamSapphire];

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return AlertDialog(
      icon: const Icon(Icons.emoji_events_outlined, color: AppColors.gold, size: 32),
      title: Text(d.ui('table.hand_over_title'), textAlign: TextAlign.center),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final seat in seats)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    margin: const EdgeInsetsDirectional.only(end: 10),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: seat.team == null ? AppColors.textMuted : _teamColors[seat.team!],
                    ),
                  ),
                  Expanded(
                    child: Text(
                      seat.name.isEmpty ? d.ui('table.empty_seat') : seat.name,
                      style: const TextStyle(color: AppColors.textPrimary),
                    ),
                  ),
                  Text(
                    '${hand.seatSummary(seat.seat).score}',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: AppColors.gold),
                  ),
                ],
              ),
            ),
          const Divider(height: 20, color: AppColors.rimLight),
          Text(d.ui('table.continuing'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
        ],
      ),
    );
  }
}
