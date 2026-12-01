import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';

import '../auth/auth_service.dart';
import '../net/colyseus_client.dart';
import '../net/friends_api.dart';
import '../screens/table_screen_router.dart';

/// Registered as `FirebaseMessaging.onBackgroundMessage` in main.dart. Needs
/// to be a top-level (or static) function per the firebase_messaging plugin
/// contract, since it runs in its own isolate when the app is terminated.
/// No work needed here - the system tray notification is shown automatically
/// from the message's `notification` payload; a tap on it is handled by
/// PushService once the app is back in the foreground.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {}

/// Wires Firebase Cloud Messaging for friends-mode room invites (see
/// /invites in backend/src/app.config.ts): keeps the server's copy of this
/// device's token fresh, and routes a tapped invite straight into the table
/// it names, bypassing the home screen entirely.
class PushService {
  PushService._();
  static final instance = PushService._();

  final _messaging = FirebaseMessaging.instance;
  GlobalKey<NavigatorState>? _navigatorKey;
  String Function()? _serverUrl;

  /// Call once at startup. [navigatorKey] lets a tapped invite push a route
  /// without a BuildContext (taps can arrive while backgrounded/terminated).
  /// [serverUrl] is read lazily on each use, so it tracks the server-url field.
  Future<void> init({required GlobalKey<NavigatorState> navigatorKey, required String Function() serverUrl}) async {
    _navigatorKey = navigatorKey;
    _serverUrl = serverUrl;

    FirebaseMessaging.onMessageOpenedApp.listen(_handleTap);
    final initial = await _messaging.getInitialMessage();
    if (initial != null) await _handleTap(initial);
  }

  /// Requests notification permission and (re)registers this device's FCM
  /// token with the server. Call right after a successful sign-in - the
  /// server row the token is stored against only exists once the profile is
  /// complete, which sign-in already guarantees (see phone_auth_screen.dart).
  Future<void> registerForSignedInUser() async {
    final settings = await _messaging.requestPermission(alert: true, badge: true, sound: true);
    if (settings.authorizationStatus == AuthorizationStatus.denied) return;
    final token = await _messaging.getToken();
    if (token != null) await _uploadToken(token);
    _messaging.onTokenRefresh.listen(_uploadToken);
  }

  Future<void> _uploadToken(String token) async {
    final idToken = await AuthService.instance.idToken();
    final serverUrl = _serverUrl?.call();
    if (idToken == null || serverUrl == null) return;
    try {
      await FriendsApi(serverUrl).registerFcmToken(idToken, token);
    } catch (_) {
      // Best-effort: a missed refresh just means no pushes until the next one.
    }
  }

  Future<void> _handleTap(RemoteMessage message) async {
    if (message.data['type'] != 'room_invite') return;
    final roomId = message.data['roomId'];
    final game = message.data['game'];
    final inviteId = int.tryParse(message.data['inviteId'] ?? '');
    final navigator = _navigatorKey?.currentState;
    final serverUrl = _serverUrl?.call();
    final idToken = await AuthService.instance.idToken();
    if (roomId == null || game == null || navigator == null || serverUrl == null || idToken == null) return;

    // Best-effort: mark the persisted invite accepted so it drops off the
    // Invites tab - a live push tap is itself an acceptance. Not awaited for
    // the join below, which must proceed even if this fails (e.g. a stale
    // invite id from an old notification still sitting in the tray).
    if (inviteId != null) {
      unawaited(() async {
        try {
          await FriendsApi(serverUrl).respondToInvite(idToken, inviteId: inviteId, accept: true);
        } catch (_) {}
      }());
    }

    final options = {'game': game, 'mode': 'friends', 'idToken': idToken};
    navigator.push(MaterialPageRoute<void>(
      builder: (_) => tableScreenFor(game: game, serverUrl: serverUrl, options: options, joinMode: JoinMode.joinById, roomId: roomId),
    ));
  }
}
