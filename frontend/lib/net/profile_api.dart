import 'dart:convert';

import 'package:http/http.dart' as http;

import '../models/user_profile.dart';

/// Thin REST client for GET/PUT /profile (see backend/src/app.config.ts).
class ProfileApi {
  ProfileApi(String serverUrl) : _base = Uri.parse(serverUrl);

  final Uri _base;

  Uri _uri(String path) => _base.replace(path: path);

  /// Returns null if the user hasn't completed their profile yet (404).
  Future<UserProfile?> fetch(String idToken) async {
    final res = await http.get(_uri('/profile'), headers: {'Authorization': 'Bearer $idToken'});
    if (res.statusCode == 404) return null;
    if (res.statusCode != 200) throw Exception('profile fetch failed: HTTP ${res.statusCode}');
    return UserProfile.fromJson(jsonDecode(res.body) as Map<String, Object?>);
  }

  Future<UserProfile> save(
    String idToken, {
    required String displayName,
    required String country,
    required String avatarId,
    String? email,
  }) async {
    final res = await http.put(
      _uri('/profile'),
      headers: {'Authorization': 'Bearer $idToken', 'Content-Type': 'application/json'},
      body: jsonEncode({
        'displayName': displayName,
        'country': country,
        'avatarId': avatarId,
        if (email != null && email.isNotEmpty) 'email': email,
      }),
    );
    if (res.statusCode != 200) throw Exception('profile save failed: HTTP ${res.statusCode} ${res.body}');
    return UserProfile.fromJson(jsonDecode(res.body) as Map<String, Object?>);
  }

  /// Sets (or clears, via null) the signed-in player's explicit dialect
  /// override - see nav.account's dialect setting and PUT /dialect.
  Future<void> setDialect(String idToken, String? dialectId) async {
    final res = await http.put(
      _uri('/dialect'),
      headers: {'Authorization': 'Bearer $idToken', 'Content-Type': 'application/json'},
      body: jsonEncode({'dialect': dialectId}),
    );
    if (res.statusCode != 200) throw Exception('dialect save failed: HTTP ${res.statusCode} ${res.body}');
  }
}
