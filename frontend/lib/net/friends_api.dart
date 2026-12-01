import 'dart:convert';

import 'package:http/http.dart' as http;

import '../models/invite.dart';

/// A registered app user found by matching a hashed contact phone number.
/// [hash] echoes back which of the sent hashes matched, so the caller can map
/// it back to the local contact it was computed from.
class ContactMatch {
  ContactMatch({required this.hash, required this.uid, required this.displayName, required this.avatarId});

  factory ContactMatch.fromJson(Map<String, Object?> j) => ContactMatch(
        hash: j['hash'] as String,
        uid: j['uid'] as String,
        displayName: j['displayName'] as String,
        avatarId: j['avatarId'] as String,
      );

  final String hash;
  final String uid;
  final String displayName;
  final String avatarId;
}

/// REST client for the friends-mode contact matching + invite endpoints (see
/// /contacts/match, /fcm-token, /invites in backend/src/app.config.ts).
class FriendsApi {
  FriendsApi(String serverUrl) : _base = Uri.parse(serverUrl);

  final Uri _base;

  Uri _uri(String path) => _base.replace(path: path);

  /// Sends SHA-256 hashes of the device's contact numbers (never the raw
  /// numbers - see contacts_service.dart) and gets back which ones are
  /// registered Dinari users.
  Future<List<ContactMatch>> matchContacts(String idToken, List<String> hashes) async {
    final res = await http.post(
      _uri('/contacts/match'),
      headers: {'Authorization': 'Bearer $idToken', 'Content-Type': 'application/json'},
      body: jsonEncode({'hashes': hashes}),
    );
    if (res.statusCode != 200) throw Exception('contacts/match failed: HTTP ${res.statusCode}');
    final body = jsonDecode(res.body) as Map<String, Object?>;
    return (body['matches'] as List<dynamic>)
        .map((m) => ContactMatch.fromJson(m as Map<String, Object?>))
        .toList();
  }

  /// Registers/refreshes this device's FCM token so room invites can reach it.
  Future<void> registerFcmToken(String idToken, String token) async {
    await http.put(
      _uri('/fcm-token'),
      headers: {'Authorization': 'Bearer $idToken', 'Content-Type': 'application/json'},
      body: jsonEncode({'token': token}),
    );
  }

  /// Pushes a "join my room" notification to [toUid]. Returns false if the
  /// friend has no registered device (never granted notification permission,
  /// or hasn't opened the app) - the caller should fall back to sharing the
  /// room code directly in that case.
  Future<bool> sendInvite(String idToken, {required String toUid, required String roomId, required String game}) async {
    final res = await http.post(
      _uri('/invites'),
      headers: {'Authorization': 'Bearer $idToken', 'Content-Type': 'application/json'},
      body: jsonEncode({'toUid': toUid, 'roomId': roomId, 'game': game}),
    );
    if (res.statusCode != 200) return false;
    final body = jsonDecode(res.body) as Map<String, Object?>;
    return body['ok'] == true;
  }

  /// Pending invites addressed to the signed-in player, newest first - the
  /// durable record behind the Invites tab (unlike the transient FCM push).
  Future<List<Invite>> getInvites(String idToken) async {
    final res = await http.get(_uri('/invites'), headers: {'Authorization': 'Bearer $idToken'});
    if (res.statusCode != 200) throw Exception('invites fetch failed: HTTP ${res.statusCode}');
    final body = jsonDecode(res.body) as Map<String, Object?>;
    return (body['invites'] as List<dynamic>).map((m) => Invite.fromJson(m as Map<String, Object?>)).toList();
  }

  /// Accepts or declines a pending invite. Throws if it's not found, isn't
  /// addressed to the caller, or was already responded to.
  Future<Invite> respondToInvite(String idToken, {required int inviteId, required bool accept}) async {
    final res = await http.post(
      _uri('/invites/$inviteId/respond'),
      headers: {'Authorization': 'Bearer $idToken', 'Content-Type': 'application/json'},
      body: jsonEncode({'action': accept ? 'accept' : 'decline'}),
    );
    if (res.statusCode != 200) throw Exception('invite respond failed: HTTP ${res.statusCode}');
    return Invite.fromJson(jsonDecode(res.body) as Map<String, Object?>);
  }
}
