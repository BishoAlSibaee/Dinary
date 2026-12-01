import 'package:flutter/material.dart';

import '../screens/phone_auth_screen.dart';
import '../services/push_service.dart';
import 'auth_service.dart';

/// Friends/random (and the Account/Invites tabs) require a verified phone
/// sign-in first - a firm product decision, not a default (solo-vs-bots stays
/// guest forever). Pushes the sign-in screen if needed and returns false if
/// the player backs out without completing it. Registers this device for
/// push on a fresh sign-in; the caller is responsible for refreshing its own
/// copy of the profile afterwards (this helper has no opinion on that).
Future<bool> ensureSignedIn(BuildContext context, String serverUrl) async {
  if (AuthService.instance.currentUser != null) return true;
  final result = await Navigator.of(context).push<bool>(
    MaterialPageRoute<bool>(builder: (_) => PhoneAuthScreen(serverUrl: serverUrl)),
  );
  if (result == true) {
    await PushService.instance.registerForSignedInUser();
  }
  return result == true;
}
