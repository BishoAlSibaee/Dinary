import 'package:flutter/material.dart';

import '../auth/auth_service.dart';
import '../auth/ensure_signed_in.dart';
import '../l10n/dialect.dart';
import '../l10n/dialect_detection.dart';
import '../models/user_profile.dart';
import '../net/colyseus_client.dart';
import '../net/profile_api.dart';
import '../theme/app_theme.dart';
import 'table_screen_router.dart';

/// The "الرئيسية" tab: game + mode selection (solo vs bots, a friends room -
/// create + share a code, or join one - and random matchmaking, which falls
/// back to bots if nobody else joins in time - see RANDOM_FILL_TIMEOUT_MS on
/// the server). Account/profile management lives in the Account tab now -
/// this screen only reads the profile for the `name` option it sends when
/// joining a table.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.server, this.initialProfile});

  /// Owned by `MainShell` (shared across tabs) - the dev server-url override field.
  final TextEditingController server;
  /// Pre-fetched by `SplashScreen` (for an already-signed-in player).
  final UserProfile? initialProfile;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  bool _partnership = true;
  String _game = 'tarneeb41'; // 'tarneeb41' | 'trix' | 'baloot' | 'tarneeb61'
  /// Null when signed out, or while the signed-in player's profile hasn't
  /// loaded yet - games joined while null just don't send a `name` option
  /// (the server falls back to "لاعب N" for the seat label).
  late UserProfile? _profile = widget.initialProfile;

  /// Re-fetches the signed-in player's profile (name, avatar, coin balance -
  /// see /profile in backend/src/app.config.ts). Called after sign-in and
  /// after returning from a table, since a finished friends/random match may
  /// have changed the balance.
  Future<void> _refreshProfile() async {
    final idToken = await AuthService.instance.idToken();
    if (idToken == null) return;
    try {
      final profile = await ProfileApi(widget.server.text.trim()).fetch(idToken);
      if (mounted) setState(() => _profile = profile);
      if (mounted) await reconcileAutoDialect(context, profile);
    } catch (_) {
      // Best-effort display only - not worth surfacing an error for this.
    }
  }

  void _playSolo() {
    final options = {
      'game': _game,
      'mode': 'solo_bots',
      'partnership': _partnership,
      'botDifficulty': 'easy',
      // Uses the account name if already signed in (e.g. from a prior
      // friends/random session); otherwise the server falls back to "لاعب N"
      // for the seat label - solo-vs-bots itself never requires signing in.
      if (_profile != null) 'name': _profile!.displayName,
    };
    _openTable(options);
  }

  Future<void> _playRandom() async {
    if (!await ensureSignedIn(context, widget.server.text.trim())) return;
    await _refreshProfile();
    final options = {
      'game': _game,
      'mode': 'random',
      'botDifficulty': 'easy',
      'idToken': await AuthService.instance.idToken(),
      if (_profile != null) 'name': _profile!.displayName,
    };
    _openTable(options, joinMode: JoinMode.joinOrCreate);
  }

  Future<void> _createFriendsRoom() async {
    final options = {
      'game': _game,
      'mode': 'friends',
      'idToken': await AuthService.instance.idToken(),
      if (_profile != null) 'name': _profile!.displayName,
    };
    _openTable(options);
  }

  Future<void> _joinFriendsRoom(String code) async {
    final trimmed = code.trim();
    if (trimmed.isEmpty) return;
    final options = {
      'game': _game,
      'mode': 'friends',
      'idToken': await AuthService.instance.idToken(),
      if (_profile != null) 'name': _profile!.displayName,
    };
    _openTable(options, joinMode: JoinMode.joinById, roomId: trimmed);
  }

  void _openTable(Map<String, Object?> options, {JoinMode joinMode = JoinMode.create, String? roomId}) {
    Navigator.of(context)
        .push(MaterialPageRoute<void>(
          builder: (_) => tableScreenFor(game: _game, serverUrl: widget.server.text.trim(), options: options, joinMode: joinMode, roomId: roomId),
        ))
        .then((_) => _refreshProfile());
  }

  Future<void> _showFriendsSheet() async {
    if (!await ensureSignedIn(context, widget.server.text.trim())) return;
    await _refreshProfile();
    if (!mounted) return;
    final d = DialectScope.of(context);
    final codeController = TextEditingController();
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(
          left: 20,
          right: 20,
          top: 8,
          bottom: MediaQuery.of(sheetContext).viewInsets.bottom + 24,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(d.ui('mode.friends'), style: Theme.of(sheetContext).textTheme.titleLarge),
            const SizedBox(height: 16),
            FilledButton.icon(
              icon: const Icon(Icons.add_circle_outline),
              label: Text(d.ui('friends.create_room')),
              onPressed: () {
                Navigator.of(sheetContext).pop();
                _createFriendsRoom();
              },
            ),
            const SizedBox(height: 20),
            Text(d.ui('friends.enter_code_label'), style: const TextStyle(color: AppColors.textMuted)),
            const SizedBox(height: 8),
            TextField(
              controller: codeController,
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.center,
              decoration: const InputDecoration(prefixIcon: Icon(Icons.tag)),
              onSubmitted: (code) {
                Navigator.of(sheetContext).pop();
                _joinFriendsRoom(code);
              },
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              icon: const Icon(Icons.login),
              label: Text(d.ui('friends.join')),
              onPressed: () {
                Navigator.of(sheetContext).pop();
                _joinFriendsRoom(codeController.text);
              },
            ),
          ],
        ),
      ),
    );
    codeController.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final theme = Theme.of(context);

    return Scaffold(
      body: DecoratedBox(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [AppColors.surface, AppColors.background],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
                children: [
                  const _Brand(),
                  const SizedBox(height: 28),
                  Text(d.ui('home.choose_game'), style: theme.textTheme.titleMedium),
                  const SizedBox(height: 10),
                  SegmentedButton<String>(
                    // The default selected-checkmark icon ate just enough
                    // width, with 4 segments instead of 3, to wrap the
                    // selected label onto two lines and shift the whole
                    // layout below it - the gold fill already marks the
                    // selected segment clearly, so the icon is redundant.
                    showSelectedIcon: false,
                    style: const ButtonStyle(
                      visualDensity: VisualDensity.compact,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    segments: [
                      ButtonSegment(value: 'tarneeb41', label: Text(d.ui('game.tarneeb41'), textAlign: TextAlign.center)),
                      ButtonSegment(value: 'trix', label: Text(d.ui('game.trix'), textAlign: TextAlign.center)),
                      ButtonSegment(value: 'baloot', label: Text(d.ui('game.baloot'), textAlign: TextAlign.center)),
                      ButtonSegment(value: 'tarneeb61', label: Text(d.ui('game.tarneeb61'), textAlign: TextAlign.center)),
                    ],
                    selected: {_game},
                    onSelectionChanged: (s) => setState(() => _game = s.first),
                  ),
                  const SizedBox(height: 20),
                  Text(d.ui('home.choose_mode'), style: theme.textTheme.titleMedium),
                  const SizedBox(height: 10),
                  Container(
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: AppColors.goldDark.withValues(alpha: 0.6)),
                      boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 10, offset: Offset(0, 4))],
                    ),
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(children: [
                          const _IconBadge(icon: Icons.smart_toy_outlined),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(d.ui('mode.solo_bots'), style: theme.textTheme.titleMedium),
                          ),
                        ]),
                        // Baloot and Tarneeb 61 have no "no partnership" mode at all (see
                        // their RULES.md) - the toggle would be misleading, so it's not offered.
                        if (_game != 'baloot' && _game != 'tarneeb61') ...[
                          SegmentedButton<bool>(
                            showSelectedIcon: false,
                            segments: [
                              ButtonSegment(value: true, label: Text(d.ui('solo.partnership'), textAlign: TextAlign.center)),
                              ButtonSegment(value: false, label: Text(d.ui('solo.no_partnership'), textAlign: TextAlign.center)),
                            ],
                            selected: {_partnership},
                            onSelectionChanged: (s) => setState(() => _partnership = s.first),
                          ),
                          const SizedBox(height: 14),
                        ],
                        FilledButton.icon(
                          onPressed: _playSolo,
                          icon: const Icon(Icons.play_arrow),
                          label: Text(d.ui('home.play')),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  _ModeTile(icon: Icons.group_outlined, label: d.ui('mode.friends'), onTap: _showFriendsSheet),
                  const SizedBox(height: 8),
                  _ModeTile(icon: Icons.shuffle, label: d.ui('mode.random'), hint: d.ui('mode.random_hint'), onTap: _playRandom),
                  const SizedBox(height: 20),
                  Theme(
                    data: theme.copyWith(dividerColor: Colors.transparent),
                    child: ExpansionTile(
                      title: Text(d.ui('home.server_url'), style: const TextStyle(color: AppColors.textMuted)),
                      collapsedIconColor: AppColors.textMuted,
                      iconColor: AppColors.gold,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: TextField(
                            controller: widget.server,
                            textDirection: TextDirection.ltr,
                            decoration: const InputDecoration(prefixIcon: Icon(Icons.dns_outlined)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// App identity: the official Dinari crest logo (gold shield + suit motifs
/// on navy, ديناري = "dinari", the suit this app is named after).
class _Brand extends StatelessWidget {
  const _Brand();

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Column(
      children: [
        Container(
          width: 112,
          height: 112,
          decoration: const BoxDecoration(
            shape: BoxShape.circle,
            boxShadow: [BoxShadow(color: Colors.black54, blurRadius: 18, offset: Offset(0, 8))],
          ),
          clipBehavior: Clip.antiAlias,
          // A tighter crop than the launcher-icon source (logo.jpg) - that
          // file has a wide background margin around the ring, which left a
          // visibly mismatched navy "halo" once clipped into this small
          // circle; this crop brings the ring to the edges instead.
          child: Image.asset('assets/branding/logo_badge.jpg', fit: BoxFit.cover),
        ),
        const SizedBox(height: 12),
        Text(d.ui('app.title'), style: AppTheme.heading(fontSize: 32, fontWeight: FontWeight.w700, color: AppColors.gold)),
      ],
    );
  }
}

class _IconBadge extends StatelessWidget {
  const _IconBadge({required this.icon});

  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        color: AppColors.gold.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Icon(icon, color: AppColors.gold, size: 22),
    );
  }
}

class _ModeTile extends StatelessWidget {
  const _ModeTile({required this.icon, required this.label, required this.onTap, this.hint});

  final IconData icon;
  final String label;
  final String? hint;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: ListTile(
          leading: Icon(icon, color: AppColors.gold),
          title: Text(label, style: const TextStyle(color: AppColors.textPrimary)),
          subtitle: hint == null ? null : Text(hint!, style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
          trailing: const Icon(Icons.chevron_left, color: AppColors.textMuted),
        ),
      ),
    );
  }
}
