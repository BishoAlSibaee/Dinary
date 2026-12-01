import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../auth/auth_service.dart';
import '../auth/ensure_signed_in.dart';
import '../l10n/dialect.dart';
import '../l10n/dialect_detection.dart';
import '../models/avatar.dart';
import '../models/user_profile.dart';
import '../net/profile_api.dart';
import '../theme/app_theme.dart';
import '../widgets/guest_prompt.dart';
import 'complete_profile_screen.dart';
import 'match_history_screen.dart';

/// The "حسابي" tab: profile summary + edit / match history / sign-out for a
/// signed-in player, or a sign-in prompt for a guest. Previously this was
/// split between an AppBar popup menu on the home screen and a button buried
/// inside the profile-edit screen - this tab is now the one place for it.
class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key, required this.serverUrl, this.initialProfile});

  final String serverUrl;
  /// Pre-fetched by `SplashScreen` for an already-signed-in player, so this
  /// tab doesn't need its own redundant fetch on the common cold-start path.
  final UserProfile? initialProfile;

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  late UserProfile? _profile = widget.initialProfile;

  @override
  void initState() {
    super.initState();
    if (AuthService.instance.currentUser != null && _profile == null) _refreshProfile();
  }

  Future<void> _refreshProfile() async {
    final idToken = await AuthService.instance.idToken();
    if (idToken == null) return;
    try {
      final profile = await ProfileApi(widget.serverUrl).fetch(idToken);
      if (mounted) setState(() => _profile = profile);
      if (mounted) await reconcileAutoDialect(context, profile);
    } catch (_) {
      // Best-effort display only - not worth surfacing an error for this.
    }
  }

  Future<void> _signIn() async {
    if (!await ensureSignedIn(context, widget.serverUrl)) return;
    await _refreshProfile();
  }

  void _signOut() {
    AuthService.instance.signOut();
    setState(() => _profile = null);
  }

  Future<void> _editProfile() async {
    final idToken = await AuthService.instance.idToken();
    if (idToken == null || !mounted) return;
    // Fetch fresh rather than trusting `_profile` (which may be stale) right
    // before handing it to the edit form as the starting values.
    final existing = await ProfileApi(widget.serverUrl).fetch(idToken);
    if (mounted) setState(() => _profile = existing);
    if (!mounted) return;
    await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(builder: (_) => CompleteProfileScreen(serverUrl: widget.serverUrl, idToken: idToken, existing: existing)),
    );
    await _refreshProfile();
  }

  Future<void> _openMatchHistory() async {
    final idToken = await AuthService.instance.idToken();
    if (idToken == null || !mounted) return;
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => MatchHistoryScreen(serverUrl: widget.serverUrl, idToken: idToken)),
    );
  }

  /// `null` means "auto" (clear the override, re-resolve from country/device).
  Future<void> _changeDialect(String? dialectId) async {
    final resolvedId = dialectId ?? _autoDialectId();
    await DialectScope.controllerOf(context).switchTo(resolvedId);

    final prefs = await SharedPreferences.getInstance();
    if (dialectId == null) {
      await prefs.remove(dialectPrefsKey);
    } else {
      await prefs.setString(dialectPrefsKey, dialectId);
    }

    if (AuthService.instance.currentUser != null) {
      final idToken = await AuthService.instance.idToken();
      if (idToken != null) {
        try {
          await ProfileApi(widget.serverUrl).setDialect(idToken, dialectId);
          await _refreshProfile(); // refresh so `_profile.dialect` reflects the new value
        } catch (_) {
          // Best-effort - the setting already applied locally; a retry next edit will re-sync it.
        }
      }
    }
  }

  /// What "auto" currently resolves to: the signed-in profile's country, or
  /// (guest, or no country yet) the device's own region.
  String _autoDialectId() {
    if (AuthService.instance.currentUser != null && _profile != null) {
      return dialectIdForCountry(_profile!.country) ?? Dialect.defaultId;
    }
    return detectDeviceDialectId() ?? Dialect.defaultId;
  }

  static const _autoSentinel = '__auto__';

  Future<void> _openDialectPicker() async {
    final d = DialectScope.of(context);
    String? currentOverride;
    if (AuthService.instance.currentUser != null) {
      currentOverride = _profile?.dialect;
    } else {
      final prefs = await SharedPreferences.getInstance();
      currentOverride = prefs.getString(dialectPrefsKey);
    }
    if (!mounted) return;

    final selected = currentOverride ?? _autoSentinel;
    final chosen = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) {
        Widget tile(String value, String label) => ListTile(
              title: Text(label),
              trailing: selected == value ? const Icon(Icons.check, color: AppColors.gold) : null,
              onTap: () => Navigator.of(sheetContext).pop(value),
            );
        return Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.all(12),
              child: Text(d.ui('profile.dialect_label'), style: Theme.of(sheetContext).textTheme.titleMedium),
            ),
            tile(_autoSentinel, d.ui('profile.dialect_auto')),
            for (final entry in kAvailableDialects) tile(entry.$1, entry.$2),
          ],
        );
      },
    );
    if (chosen == null) return; // dismissed without picking anything
    await _changeDialect(chosen == _autoSentinel ? null : chosen);
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final profile = _profile;

    return Scaffold(
      appBar: AppBar(title: Text(d.ui('nav.account'))),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
              child: _AccountTile(icon: Icons.translate, label: d.ui('profile.dialect_label'), onTap: _openDialectPicker),
            ),
            Expanded(
              child: AuthService.instance.currentUser == null
                  ? GuestPrompt(onSignIn: _signIn)
                  : profile == null
                      ? const Center(child: CircularProgressIndicator())
                      : ListView(
                          padding: const EdgeInsets.all(20),
                          children: [
                            _ProfileHeader(profile: profile),
                            const SizedBox(height: 28),
                            _AccountTile(icon: Icons.edit_outlined, label: d.ui('profile.edit_title'), onTap: _editProfile),
                            const SizedBox(height: 10),
                            _AccountTile(icon: Icons.history, label: d.ui('history.title'), onTap: _openMatchHistory),
                            const SizedBox(height: 10),
                            _AccountTile(icon: Icons.logout, label: d.ui('auth.sign_out'), color: AppColors.danger, onTap: _signOut),
                          ],
                        ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProfileHeader extends StatelessWidget {
  const _ProfileHeader({required this.profile});

  final UserProfile profile;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final avatar = avatarById(profile.avatarId);
    return Column(
      children: [
        CircleAvatar(radius: 44, backgroundColor: avatar.color.withValues(alpha: 0.2), child: Icon(avatar.icon, color: avatar.color, size: 44)),
        const SizedBox(height: 12),
        Text(profile.displayName, style: AppTheme.heading(fontSize: 22, color: AppColors.textPrimary, fontWeight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text(profile.country, style: const TextStyle(color: AppColors.textMuted)),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
          decoration: BoxDecoration(color: AppColors.surfaceHigh, borderRadius: BorderRadius.circular(20)),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.monetization_on_outlined, color: AppColors.gold, size: 18),
              const SizedBox(width: 6),
              Text('${profile.balance}', style: const TextStyle(color: AppColors.gold, fontWeight: FontWeight.bold)),
              const SizedBox(width: 6),
              Text(d.ui('profile.balance_label'), style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
            ],
          ),
        ),
      ],
    );
  }
}

class _AccountTile extends StatelessWidget {
  const _AccountTile({required this.icon, required this.label, required this.onTap, this.color});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: ListTile(
          leading: Icon(icon, color: color ?? AppColors.gold),
          title: Text(label, style: TextStyle(color: color ?? AppColors.textPrimary)),
          trailing: const Icon(Icons.chevron_left, color: AppColors.textMuted),
        ),
      ),
    );
  }
}
