import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../l10n/dialect.dart';
import '../screens/invite_friends_screen.dart';
import '../theme/app_theme.dart';

/// Shown on a friends-mode table while it's still waiting for the seats to
/// fill: the room code plus copy/share actions, so the creator can hand it
/// to whoever they're inviting, and a dedicated "invite from contacts" flow
/// (push for registered friends, WhatsApp link otherwise - see
/// InviteFriendsScreen). No deep link yet (needs a domain - see backend
/// RULES/plan notes) - contacts still type the code into "عندي كود غرفة".
class FriendsRoomCode extends StatefulWidget {
  const FriendsRoomCode({
    super.key,
    required this.roomId,
    required this.hostName,
    required this.serverUrl,
    required this.game,
  });

  final String roomId;
  final String hostName;
  final String serverUrl;
  final String game;

  @override
  State<FriendsRoomCode> createState() => _FriendsRoomCodeState();
}

class _FriendsRoomCodeState extends State<FriendsRoomCode> {
  bool _justCopied = false;

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: widget.roomId));
    if (!mounted) return;
    setState(() => _justCopied = true);
    Future<void>.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => _justCopied = false);
    });
  }

  Future<void> _share(Dialect d) async {
    final message = d.ui('friends.share_message', {'name': widget.hostName, 'code': widget.roomId});
    await SharePlus.instance.share(ShareParams(text: message));
  }

  void _inviteFromContacts() {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => InviteFriendsScreen(
        serverUrl: widget.serverUrl,
        roomId: widget.roomId,
        game: widget.game,
        hostName: widget.hostName,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.goldDark.withValues(alpha: 0.6)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(d.ui('friends.room_code_label'), style: const TextStyle(color: AppColors.textMuted, fontSize: 13)),
          const SizedBox(height: 6),
          Text(
            widget.roomId,
            textDirection: TextDirection.ltr,
            style: AppTheme.heading(fontSize: 28, color: AppColors.gold, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              OutlinedButton.icon(
                onPressed: _copy,
                icon: Icon(_justCopied ? Icons.check : Icons.copy_outlined, size: 18),
                label: Text(d.ui(_justCopied ? 'friends.copied' : 'friends.copy')),
              ),
              const SizedBox(width: 10),
              FilledButton.icon(
                onPressed: () => _share(d),
                icon: const Icon(Icons.share_outlined, size: 18),
                label: Text(d.ui('friends.share')),
              ),
            ],
          ),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _inviteFromContacts,
            icon: const Icon(Icons.contacts_outlined, size: 18),
            label: Text(d.ui('friends.invite_from_contacts')),
          ),
          const SizedBox(height: 10),
          Text(d.ui('friends.waiting_for_friends'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
        ],
      ),
    );
  }
}
