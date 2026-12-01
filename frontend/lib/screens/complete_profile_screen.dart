import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../models/avatar.dart';
import '../models/countries.dart';
import '../models/user_profile.dart';
import '../net/profile_api.dart';
import '../theme/app_theme.dart';
import 'match_history_screen.dart';

/// Collected once right after phone verification (or reopened later to edit):
/// display name, country, a preset avatar icon, and an optional email.
/// No payment-card entry yet - that row is a clearly-marked placeholder for
/// when digital-goods purchases are actually built.
class CompleteProfileScreen extends StatefulWidget {
  const CompleteProfileScreen({super.key, required this.serverUrl, required this.idToken, this.existing});

  final String serverUrl;
  final String idToken;
  /// Null on first-time completion; the current profile when reopened to edit.
  final UserProfile? existing;

  @override
  State<CompleteProfileScreen> createState() => _CompleteProfileScreenState();
}

class _CompleteProfileScreenState extends State<CompleteProfileScreen> {
  late final _nameController = TextEditingController(text: widget.existing?.displayName ?? '');
  late final _emailController = TextEditingController(text: widget.existing?.email ?? '');
  String? _country;
  late String _avatarId = widget.existing?.avatarId ?? kDefaultAvatarId;
  bool _busy = false;
  String? _error;

  bool get _isEditing => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final existingCountry = widget.existing?.country;
    _country = existingCountry != null && kCountries.any((c) => c.$1 == existingCountry) ? existingCountry : null;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final d = DialectScope.of(context);
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      setState(() => _error = d.ui('profile.name_required'));
      return;
    }
    final country = _country;
    if (country == null) {
      setState(() => _error = d.ui('profile.country_required'));
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ProfileApi(widget.serverUrl).save(
        widget.idToken,
        displayName: name,
        country: country,
        avatarId: _avatarId,
        email: _emailController.text.trim(),
      );
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = '$e';
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(d.ui(_isEditing ? 'profile.edit_title' : 'profile.title'))),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (_isEditing) ...[
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppColors.goldDark.withValues(alpha: 0.6)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.monetization_on_outlined, color: AppColors.gold),
                  const SizedBox(width: 10),
                  Expanded(child: Text(d.ui('profile.balance_label'), style: const TextStyle(color: AppColors.textMuted))),
                  Text('${widget.existing!.balance}', style: AppTheme.heading(fontSize: 20, color: AppColors.gold)),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Material(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(14),
              child: ListTile(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                leading: const Icon(Icons.history, color: AppColors.gold),
                title: Text(d.ui('history.title')),
                trailing: const Icon(Icons.chevron_left, color: AppColors.textMuted),
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                  builder: (_) => MatchHistoryScreen(serverUrl: widget.serverUrl, idToken: widget.idToken),
                )),
              ),
            ),
            const SizedBox(height: 20),
          ],
          Text(d.ui('profile.choose_avatar'), style: const TextStyle(color: AppColors.textMuted)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              for (final a in kAvatarOptions)
                _AvatarChoice(option: a, selected: a.id == _avatarId, onTap: () => setState(() => _avatarId = a.id)),
            ],
          ),
          const SizedBox(height: 20),
          TextField(
            controller: _nameController,
            maxLength: 40,
            decoration: InputDecoration(labelText: d.ui('profile.name_label'), prefixIcon: const Icon(Icons.badge_outlined), counterText: ''),
          ),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            initialValue: _country,
            decoration: InputDecoration(labelText: d.ui('profile.country_label'), prefixIcon: const Icon(Icons.public)),
            items: [for (final c in kCountries) DropdownMenuItem(value: c.$1, child: Text(c.$2))],
            onChanged: (v) => setState(() => _country = v),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _emailController,
            keyboardType: TextInputType.emailAddress,
            textDirection: TextDirection.ltr,
            decoration: InputDecoration(labelText: d.ui('profile.email_label'), prefixIcon: const Icon(Icons.email_outlined)),
          ),
          const SizedBox(height: 20),
          Container(
            decoration: BoxDecoration(color: AppColors.surface.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(14)),
            child: ListTile(
              enabled: false,
              leading: const Icon(Icons.credit_card_outlined, color: AppColors.textMuted),
              title: Text(d.ui('profile.payment_methods'), style: const TextStyle(color: AppColors.textMuted)),
              subtitle: Text(d.ui('profile.payment_methods_soon'), style: const TextStyle(color: AppColors.textMuted, fontSize: 11)),
            ),
          ),
          const SizedBox(height: 20),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(_error!, style: const TextStyle(color: Colors.redAccent), textAlign: TextAlign.center),
            ),
          FilledButton(
            onPressed: _busy ? null : _save,
            child: _busy
                ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : Text(d.ui(_isEditing ? 'profile.save_changes' : 'profile.save')),
          ),
        ],
      ),
    );
  }
}

class _AvatarChoice extends StatelessWidget {
  const _AvatarChoice({required this.option, required this.selected, required this.onTap});

  final AvatarOption option;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(28),
      child: Container(
        width: 56,
        height: 56,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: option.color.withValues(alpha: selected ? 0.35 : 0.15),
          border: Border.all(color: selected ? option.color : Colors.transparent, width: 2),
        ),
        child: Icon(option.icon, color: option.color, size: 28),
      ),
    );
  }
}
