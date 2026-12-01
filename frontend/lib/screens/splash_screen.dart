import 'package:flutter/material.dart';

import '../auth/auth_service.dart';
import '../config.dart';
import '../l10n/dialect.dart';
import '../l10n/dialect_detection.dart';
import '../models/user_profile.dart';
import '../net/profile_api.dart';
import '../services/push_service.dart';
import '../theme/app_theme.dart';
import 'main_shell.dart';

/// First screen shown on launch: just the Dinari crest, large, on the same
/// navy the logo itself is drawn on - no spinner, no text. While it's up,
/// this does the bootstrap work the Home/Account tabs would otherwise each
/// redo on their own (push registration + profile fetch for an
/// already-signed-in player), so `MainShell`'s tabs can open with the right
/// data already in place instead of flashing the guest look first.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    // Guarantees at least one frame gap before the Navigator call below, even
    // for a guest (who skips every other await in this method) - calling
    // Navigator synchronously inside initState (no await ever reached first)
    // trips a `!_debugLocked` assertion, since the route tree isn't settled yet.
    await Future<void>.delayed(Duration.zero);

    UserProfile? profile;
    // Relaunching while already signed in still needs a fresh token on file
    // (tokens rotate) so /invites can reach this device - same reasoning as
    // the old HomeScreen.initState comment this replaces.
    if (AuthService.instance.currentUser != null) {
      await PushService.instance.registerForSignedInUser();
      final idToken = await AuthService.instance.idToken();
      if (idToken != null) {
        try {
          profile = await ProfileApi(defaultServerUrl()).fetch(idToken);
        } catch (_) {
          // Best-effort only - the Home/Account tabs retry this themselves once up.
        }
      }
    }

    // Correct the device-locale guess main() made before any network call,
    // now that a signed-in player's real dialect (explicit override, or
    // their profile's country) is known. A guest keeps the device guess.
    if (profile != null && mounted) {
      final resolvedId = profile.dialect ?? dialectIdForCountry(profile.country) ?? Dialect.defaultId;
      try {
        await DialectScope.controllerOf(context).switchTo(resolvedId);
      } catch (_) {
        // Keep the current (device-guess) dialect rather than crash on a bad id.
      }
    }

    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(builder: (_) => MainShell(initialProfile: profile)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context).shortestSide * 0.55;
    return Scaffold(
      backgroundColor: AppColors.background,
      body: Center(
        child: Image.asset('assets/branding/logo.jpg', width: size, height: size, fit: BoxFit.contain),
      ),
    );
  }
}
