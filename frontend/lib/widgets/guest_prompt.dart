import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../theme/app_theme.dart';

/// Shown in a tab (Account, Invites) that requires a signed-in account when
/// the player is still a guest - friends/random mode's auth gate, but as a
/// standing tab state rather than a one-off modal (see ensureSignedIn).
class GuestPrompt extends StatelessWidget {
  const GuestPrompt({super.key, required this.onSignIn});

  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.person_outline, size: 56, color: AppColors.textMuted),
            const SizedBox(height: 16),
            Text(d.ui('account.sign_in_prompt'), textAlign: TextAlign.center, style: const TextStyle(color: AppColors.textMuted)),
            const SizedBox(height: 16),
            FilledButton(onPressed: onSignIn, child: Text(d.ui('account.sign_in'))),
          ],
        ),
      ),
    );
  }
}
