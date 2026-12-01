import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../theme/app_theme.dart';

/// Placeholder tab for a future digital-goods store (spending the in-game
/// coin balance) - no purchase path or payment gateway exists yet, see
/// README.md's open-questions section. Kept as a standing tab (rather than
/// hidden) so the balance has a visible destination even before it does anything.
class StoreScreen extends StatelessWidget {
  const StoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(d.ui('nav.store'))),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.storefront_outlined, size: 56, color: AppColors.gold),
              const SizedBox(height: 16),
              Text(d.ui('mode.coming_soon'), style: AppTheme.heading(fontSize: 22, color: AppColors.gold)),
              const SizedBox(height: 8),
              Text(d.ui('store.description'), textAlign: TextAlign.center, style: const TextStyle(color: AppColors.textMuted)),
            ],
          ),
        ),
      ),
    );
  }
}
