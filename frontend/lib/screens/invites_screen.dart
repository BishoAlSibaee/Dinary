import 'package:flutter/material.dart';

import '../auth/auth_service.dart';
import '../auth/ensure_signed_in.dart';
import '../l10n/dialect.dart';
import '../models/avatar.dart';
import '../models/invite.dart';
import '../net/colyseus_client.dart';
import '../net/friends_api.dart';
import '../theme/app_theme.dart';
import '../widgets/guest_prompt.dart';
import 'table_screen_router.dart';

enum _LoadState { loading, loaded, error }

/// The "الدعوات" tab: pending friend-room invites addressed to the signed-in
/// player (see GET /invites in backend/src/app.config.ts) - a durable list,
/// unlike the transient FCM push a live tap already handles (PushService).
/// Accepting joins the named room directly, same as tapping that push.
class InvitesScreen extends StatefulWidget {
  const InvitesScreen({super.key, required this.serverUrl, this.onChanged});

  final String serverUrl;
  /// Called after any accept/decline, so the host shell can refresh its nav-bar badge count.
  final VoidCallback? onChanged;

  @override
  State<InvitesScreen> createState() => _InvitesScreenState();
}

class _InvitesScreenState extends State<InvitesScreen> {
  _LoadState _state = _LoadState.loading;
  List<Invite> _invites = [];
  final _busyIds = <int>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (AuthService.instance.currentUser == null) {
      if (mounted) setState(() => _state = _LoadState.loaded);
      return;
    }
    setState(() => _state = _LoadState.loading);
    final idToken = await AuthService.instance.idToken();
    if (idToken == null) {
      if (mounted) setState(() => _state = _LoadState.error);
      return;
    }
    try {
      final invites = await FriendsApi(widget.serverUrl).getInvites(idToken);
      if (mounted) {
        setState(() {
          _invites = invites;
          _state = _LoadState.loaded;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _state = _LoadState.error);
    }
  }

  Future<void> _signIn() async {
    if (!await ensureSignedIn(context, widget.serverUrl)) return;
    await _load();
  }

  Future<void> _respond(Invite invite, bool accept) async {
    final idToken = await AuthService.instance.idToken();
    if (idToken == null) return;
    setState(() => _busyIds.add(invite.id));
    try {
      await FriendsApi(widget.serverUrl).respondToInvite(idToken, inviteId: invite.id, accept: accept);
      if (!mounted) return;
      setState(() {
        _invites.removeWhere((i) => i.id == invite.id);
        _busyIds.remove(invite.id);
      });
      widget.onChanged?.call();
      if (accept) {
        Navigator.of(context).push(MaterialPageRoute<void>(
          builder: (_) => tableScreenFor(
            game: invite.game,
            serverUrl: widget.serverUrl,
            options: {'game': invite.game, 'mode': 'friends', 'idToken': idToken},
            joinMode: JoinMode.joinById,
            roomId: invite.roomId,
          ),
        ));
      }
    } catch (_) {
      if (mounted) setState(() => _busyIds.remove(invite.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(d.ui('nav.invites'))),
      body: AuthService.instance.currentUser == null
          ? GuestPrompt(onSignIn: _signIn)
          : switch (_state) {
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
              _LoadState.loaded when _invites.isEmpty => Center(
                  child: Text(d.ui('invites.empty'), style: const TextStyle(color: AppColors.textMuted)),
                ),
              _LoadState.loaded => RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: _invites.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (_, i) => _InviteCard(
                      invite: _invites[i],
                      busy: _busyIds.contains(_invites[i].id),
                      onAccept: () => _respond(_invites[i], true),
                      onDecline: () => _respond(_invites[i], false),
                    ),
                  ),
                ),
            },
    );
  }
}

class _InviteCard extends StatelessWidget {
  const _InviteCard({required this.invite, required this.busy, required this.onAccept, required this.onDecline});

  final Invite invite;
  final bool busy;
  final VoidCallback onAccept;
  final VoidCallback onDecline;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final avatar = avatarById(invite.fromAvatarId);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: AppColors.surface, borderRadius: BorderRadius.circular(14)),
      child: Row(
        children: [
          CircleAvatar(backgroundColor: avatar.color.withValues(alpha: 0.2), child: Icon(avatar.icon, color: avatar.color)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${invite.fromName} ${d.ui('invites.invited_you')}', style: const TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(d.ui('game.${invite.game}'), style: const TextStyle(color: AppColors.textMuted, fontSize: 13)),
              ],
            ),
          ),
          if (busy)
            const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
          else ...[
            IconButton(
              onPressed: onDecline,
              icon: const Icon(Icons.close, color: AppColors.danger),
              tooltip: d.ui('invites.decline'),
            ),
            IconButton(
              onPressed: onAccept,
              icon: const Icon(Icons.check_circle, color: AppColors.gold),
              tooltip: d.ui('invites.accept'),
            ),
          ],
        ],
      ),
    );
  }
}
