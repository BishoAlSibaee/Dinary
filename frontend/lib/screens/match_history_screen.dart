import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../net/match_history_api.dart';
import '../theme/app_theme.dart';

enum _LoadState { loading, loaded, error }

/// Read-only list of the signed-in player's finished friends/random matches
/// (solo-vs-bots never appears here - that mode has no account to attribute
/// history to, see recordMatch in backend/src/db.ts).
class MatchHistoryScreen extends StatefulWidget {
  const MatchHistoryScreen({super.key, required this.serverUrl, required this.idToken});

  final String serverUrl;
  final String idToken;

  @override
  State<MatchHistoryScreen> createState() => _MatchHistoryScreenState();
}

class _MatchHistoryScreenState extends State<MatchHistoryScreen> {
  _LoadState _state = _LoadState.loading;
  List<MatchHistoryEntry> _matches = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _state = _LoadState.loading);
    try {
      final matches = await MatchHistoryApi(widget.serverUrl).fetch(widget.idToken);
      if (!mounted) return;
      setState(() {
        _matches = matches;
        _state = _LoadState.loaded;
      });
    } catch (_) {
      if (mounted) setState(() => _state = _LoadState.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(d.ui('history.title'))),
      body: switch (_state) {
        _LoadState.loading => const Center(child: CircularProgressIndicator()),
        _LoadState.error => Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(d.ui('history.error'), style: const TextStyle(color: AppColors.textMuted)),
                const SizedBox(height: 12),
                OutlinedButton(onPressed: _load, child: Text(d.ui('friends.retry'))),
              ],
            ),
          ),
        _LoadState.loaded => _matches.isEmpty
            ? Center(child: Text(d.ui('history.empty'), style: const TextStyle(color: AppColors.textMuted)))
            : ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: _matches.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (_, i) => _MatchTile(entry: _matches[i], d: d),
              ),
      },
    );
  }
}

class _MatchTile extends StatelessWidget {
  const _MatchTile({required this.entry, required this.d});

  final MatchHistoryEntry entry;
  final Dialect d;

  Color _resultColor() => switch (entry.myResult) {
        'win' => AppColors.gold,
        'tie' => AppColors.textMuted,
        _ => Colors.redAccent,
      };

  String _resultLabel() => switch (entry.myResult) {
        'win' => d.ui('history.result_win'),
        'tie' => d.ui('history.result_tie'),
        _ => d.ui('history.result_lose'),
      };

  @override
  Widget build(BuildContext context) {
    final coins = entry.coinsDelta;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _resultColor().withValues(alpha: 0.5)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${d.ui('game.${entry.game}')} · ${d.ui('mode.${entry.mode}')}',
                  style: const TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 4),
                Text(_resultLabel(), style: TextStyle(color: _resultColor(), fontSize: 13)),
              ],
            ),
          ),
          Text(
            coins > 0 ? '+$coins' : '$coins',
            style: TextStyle(color: coins > 0 ? AppColors.gold : AppColors.textMuted, fontWeight: FontWeight.bold, fontSize: 16),
          ),
        ],
      ),
    );
  }
}
