import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../auth/auth_service.dart';
import '../l10n/dialect.dart';
import '../net/friends_api.dart';
import '../net/profile_api.dart';
import '../services/contacts_service.dart';
import '../theme/app_theme.dart';

enum _LoadState { loading, permissionDenied, loaded, error }

/// Opened from a friends-mode table while it's still waiting for seats (see
/// FriendsRoomCode): matches the host's contacts against registered Dinari
/// users (contacts_service.dart hashes locally, /contacts/match on the server
/// only ever sees hashes) and offers two invite paths per the product spec -
/// a push notification for registered friends, a WhatsApp (wa.me) link for
/// everyone else.
class InviteFriendsScreen extends StatefulWidget {
  const InviteFriendsScreen({
    super.key,
    required this.serverUrl,
    required this.roomId,
    required this.game,
    required this.hostName,
  });

  final String serverUrl;
  final String roomId;
  final String game;
  final String hostName;

  @override
  State<InviteFriendsScreen> createState() => _InviteFriendsScreenState();
}

class _InviteFriendsScreenState extends State<InviteFriendsScreen> {
  _LoadState _state = _LoadState.loading;
  List<ContactMatch> _matches = [];
  List<NormalizedContact> _others = [];
  final Set<String> _invited = {};
  final Set<String> _inviteFailed = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _state = _LoadState.loading);
    final granted = await ContactsService.requestPermission();
    if (!mounted) return;
    if (!granted) {
      setState(() => _state = _LoadState.permissionDenied);
      return;
    }
    try {
      final idToken = await AuthService.instance.idToken();
      if (idToken == null) throw Exception('not signed in');
      final profile = await ProfileApi(widget.serverUrl).fetch(idToken);
      final contacts = await ContactsService.loadContacts(defaultRegionIsoCode: profile?.country ?? 'SY');

      final hashes = contacts.where((c) => c.hash != null).map((c) => c.hash!).toSet().toList();
      final matches = hashes.isEmpty ? <ContactMatch>[] : await FriendsApi(widget.serverUrl).matchContacts(idToken, hashes);
      final matchedHashes = matches.map((m) => m.hash).toSet();

      // A contact can have several numbers; only offer each phone once, and
      // drop numbers that already matched a registered friend above.
      final seenPhones = <String>{};
      final others = <NormalizedContact>[];
      for (final contact in contacts) {
        final key = contact.e164 ?? contact.rawPhone;
        if (!seenPhones.add(key)) continue;
        if (contact.hash != null && matchedHashes.contains(contact.hash)) continue;
        others.add(contact);
      }

      if (!mounted) return;
      setState(() {
        _matches = matches;
        _others = others;
        _state = _LoadState.loaded;
      });
    } catch (_) {
      if (mounted) setState(() => _state = _LoadState.error);
    }
  }

  Future<void> _invite(ContactMatch match) async {
    final idToken = await AuthService.instance.idToken();
    if (idToken == null) return;
    final sent = await FriendsApi(widget.serverUrl)
        .sendInvite(idToken, toUid: match.uid, roomId: widget.roomId, game: widget.game);
    if (!mounted) return;
    setState(() {
      if (sent) {
        _invited.add(match.uid);
      } else {
        _inviteFailed.add(match.uid);
      }
    });
  }

  Future<void> _inviteViaWhatsApp(NormalizedContact contact, Dialect d) async {
    final digits = (contact.e164 ?? contact.rawPhone).replaceAll(RegExp(r'[^0-9]'), '');
    final message = d.ui('friends.whatsapp_invite_message', {'name': widget.hostName, 'code': widget.roomId});
    await launchUrl(Uri.https('wa.me', '/$digits', {'text': message}), mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(d.ui('friends.contacts_title'))),
      body: switch (_state) {
        _LoadState.loading => const Center(child: CircularProgressIndicator()),
        _LoadState.permissionDenied => _Message(text: d.ui('friends.contacts_permission_denied'), onRetry: _load, d: d),
        _LoadState.error => _Message(text: d.ui('friends.contacts_error'), onRetry: _load, d: d),
        _LoadState.loaded => _buildList(d),
      },
    );
  }

  Widget _buildList(Dialect d) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(d.ui('friends.registered_friends_title'), style: const TextStyle(color: AppColors.textMuted, fontSize: 13)),
        const SizedBox(height: 8),
        if (_matches.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(d.ui('friends.no_registered_friends'), style: const TextStyle(color: AppColors.textMuted)),
          )
        else
          ..._matches.map((m) => _FriendTile(
                match: m,
                sent: _invited.contains(m.uid),
                failed: _inviteFailed.contains(m.uid),
                onInvite: () => _invite(m),
                d: d,
              )),
        const SizedBox(height: 24),
        Text(d.ui('friends.other_contacts_title'), style: const TextStyle(color: AppColors.textMuted, fontSize: 13)),
        const SizedBox(height: 8),
        if (_others.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(d.ui('friends.no_other_contacts'), style: const TextStyle(color: AppColors.textMuted)),
          )
        else
          ..._others.map((c) => ListTile(
                leading: const Icon(Icons.chat_outlined, color: AppColors.gold),
                title: Text(c.displayName),
                trailing: FilledButton.tonal(
                  onPressed: () => _inviteViaWhatsApp(c, d),
                  child: Text(d.ui('friends.invite_via_whatsapp')),
                ),
              )),
      ],
    );
  }
}

class _FriendTile extends StatelessWidget {
  const _FriendTile({required this.match, required this.sent, required this.failed, required this.onInvite, required this.d});

  final ContactMatch match;
  final bool sent;
  final bool failed;
  final VoidCallback onInvite;
  final Dialect d;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: const Icon(Icons.person_outline, color: AppColors.gold),
      title: Text(match.displayName),
      subtitle: failed ? Text(d.ui('friends.invite_failed'), style: const TextStyle(color: Colors.redAccent, fontSize: 12)) : null,
      trailing: sent
          ? const Icon(Icons.check_circle, color: AppColors.gold)
          : FilledButton(onPressed: onInvite, child: Text(d.ui('friends.invite_button'))),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.text, required this.onRetry, required this.d});

  final String text;
  final VoidCallback onRetry;
  final Dialect d;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(text, textAlign: TextAlign.center, style: const TextStyle(color: AppColors.textMuted)),
            const SizedBox(height: 16),
            OutlinedButton(onPressed: onRetry, child: Text(d.ui('friends.retry'))),
          ],
        ),
      ),
    );
  }
}
