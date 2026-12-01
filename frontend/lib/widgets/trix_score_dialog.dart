import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/table_view.dart';
import '../models/trix_view.dart';
import '../theme/app_theme.dart';

/// Shown once when a Trix hand ends: the running score for each team (or
/// each player, in solo mode). Auto-dismissed by the caller once the next
/// hand starts.
class TrixScoreDialog extends StatelessWidget {
  const TrixScoreDialog({super.key, required this.view, required this.seats});

  final TrixView view;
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
          if (view.partnership)
            for (final team in [0, 1]) _row(color: _teamColors[team], label: d.ui('table.team', {'team': team + 1}), score: view.scores[team]! + view.scores[team + 2]!)
          else
            for (final seat in seats) _row(color: null, label: seat.name.isEmpty ? d.ui('table.empty_seat') : seat.name, score: view.scores[seat.seat]!),
          const Divider(height: 20, color: AppColors.rimLight),
          Text(d.ui('table.continuing'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
        ],
      ),
    );
  }

  Widget _row({required Color? color, required String label, required int score}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          if (color != null)
            Container(
              width: 10,
              height: 10,
              margin: const EdgeInsetsDirectional.only(end: 10),
              decoration: BoxDecoration(shape: BoxShape.circle, color: color),
            ),
          Expanded(child: Text(label, style: const TextStyle(color: AppColors.textPrimary))),
          Text('$score', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: AppColors.gold)),
        ],
      ),
    );
  }
}
