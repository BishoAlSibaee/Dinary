import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/tarneeb61_view.dart';
import '../theme/app_theme.dart';

/// Shown once when a Tarneeb 61 deal ends: that deal's score breakdown, plus
/// the running cumulative score for each team. Auto-dismissed by the caller
/// once the next deal starts.
class Tarneeb61ScoreDialog extends StatelessWidget {
  const Tarneeb61ScoreDialog({super.key, required this.view});

  final Tarneeb61View view;

  static const _teamColors = [AppColors.teamGold, AppColors.teamSapphire];

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final lastDeal = view.lastDealResult;
    return AlertDialog(
      icon: const Icon(Icons.emoji_events_outlined, color: AppColors.gold, size: 32),
      title: Text(d.ui('table.hand_over_title'), textAlign: TextAlign.center),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (lastDeal != null) ...[
            Text(d.ui('table.this_deal'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
            const SizedBox(height: 4),
            _row(color: _teamColors[0], label: d.ui('table.team', {'team': 1}), score: lastDeal.team0Points),
            _row(color: _teamColors[1], label: d.ui('table.team', {'team': 2}), score: lastDeal.team1Points),
            const Divider(height: 20, color: AppColors.rimLight),
            Text(d.ui('table.total'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
            const SizedBox(height: 4),
          ],
          _row(color: _teamColors[0], label: d.ui('table.team', {'team': 1}), score: view.scores[0] ?? 0),
          _row(color: _teamColors[1], label: d.ui('table.team', {'team': 2}), score: view.scores[1] ?? 0),
          const Divider(height: 20, color: AppColors.rimLight),
          Text(d.ui('table.continuing'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
        ],
      ),
    );
  }

  Widget _row({required Color color, required String label, required int score}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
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
