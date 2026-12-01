import 'package:flutter/material.dart';

import '../auth/auth_service.dart';
import '../config.dart';
import '../l10n/dialect.dart';
import '../models/user_profile.dart';
import '../net/friends_api.dart';
import 'account_screen.dart';
import 'home_screen.dart';
import 'invites_screen.dart';
import 'store_screen.dart';

/// Hosts the app's 4 persistent bottom-nav tabs - الرئيسية (play), حسابي
/// (account), المتجر (store, placeholder for now), الدعوات (pending friend
/// invites, with a badge count). Each tab keeps its own Scaffold/AppBar; this
/// shell only owns the shared dev server-url field (so every tab reaches the
/// same server) and the invite-count badge.
class MainShell extends StatefulWidget {
  const MainShell({super.key, this.initialProfile});

  /// Pre-fetched by `SplashScreen` for an already-signed-in player.
  final UserProfile? initialProfile;

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  final _server = TextEditingController(text: defaultServerUrl());
  int _index = 0;
  int _pendingInviteCount = 0;

  @override
  void initState() {
    super.initState();
    // Re-render every tab with the new URL the moment it's edited (the field
    // itself lives inside the Home tab) - see `widget.server` reads in HomeScreen.
    _server.addListener(_onServerChanged);
    _refreshInviteCount();
  }

  void _onServerChanged() => setState(() {});

  @override
  void dispose() {
    _server.removeListener(_onServerChanged);
    _server.dispose();
    super.dispose();
  }

  Future<void> _refreshInviteCount() async {
    if (AuthService.instance.currentUser == null) {
      if (mounted) setState(() => _pendingInviteCount = 0);
      return;
    }
    final idToken = await AuthService.instance.idToken();
    if (idToken == null) return;
    try {
      final invites = await FriendsApi(_server.text.trim()).getInvites(idToken);
      if (mounted) setState(() => _pendingInviteCount = invites.length);
    } catch (_) {
      // Best-effort badge only - not worth surfacing an error for this.
    }
  }

  void _onDestinationSelected(int i) {
    setState(() => _index = i);
    if (i == 3) _refreshInviteCount();
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final serverUrl = _server.text.trim();

    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: [
          HomeScreen(server: _server, initialProfile: widget.initialProfile),
          AccountScreen(serverUrl: serverUrl, initialProfile: widget.initialProfile),
          const StoreScreen(),
          InvitesScreen(serverUrl: serverUrl, onChanged: _refreshInviteCount),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: _onDestinationSelected,
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home), label: d.ui('nav.home')),
          NavigationDestination(icon: const Icon(Icons.person_outline), selectedIcon: const Icon(Icons.person), label: d.ui('nav.account')),
          NavigationDestination(
            icon: const Icon(Icons.storefront_outlined),
            selectedIcon: const Icon(Icons.storefront),
            label: d.ui('nav.store'),
          ),
          NavigationDestination(
            icon: Badge(label: Text('$_pendingInviteCount'), isLabelVisible: _pendingInviteCount > 0, child: const Icon(Icons.mail_outline)),
            selectedIcon: Badge(label: Text('$_pendingInviteCount'), isLabelVisible: _pendingInviteCount > 0, child: const Icon(Icons.mail)),
            label: d.ui('nav.invites'),
          ),
        ],
      ),
    );
  }
}
