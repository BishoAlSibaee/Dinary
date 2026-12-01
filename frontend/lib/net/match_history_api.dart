import 'dart:convert';

import 'package:http/http.dart' as http;

/// One seat's outcome within a finished match (see MatchPlayerResult in backend/src/db.ts).
class MatchPlayerResult {
  MatchPlayerResult({required this.seat, required this.name, required this.isBot, required this.score, required this.result});

  factory MatchPlayerResult.fromJson(Map<String, Object?> j) => MatchPlayerResult(
        seat: j['seat'] as int,
        name: j['name'] as String,
        isBot: j['isBot'] as bool,
        score: j['score'] as int,
        result: j['result'] as String,
      );

  final int seat;
  final String name;
  final bool isBot;
  final int score;
  /// "win" | "lose" | "tie"
  final String result;
}

/// A finished match as it appears in the signed-in player's own history (see
/// GET /matches in backend/src/app.config.ts, backed by getMatchHistory in db.ts).
class MatchHistoryEntry {
  MatchHistoryEntry({
    required this.matchId,
    required this.game,
    required this.mode,
    required this.partnership,
    required this.finishedAt,
    required this.mySeat,
    required this.myScore,
    required this.myResult,
    required this.coinsDelta,
    required this.players,
  });

  factory MatchHistoryEntry.fromJson(Map<String, Object?> j) => MatchHistoryEntry(
        matchId: j['matchId'] as int,
        game: j['game'] as String,
        mode: j['mode'] as String,
        partnership: j['partnership'] as bool,
        finishedAt: DateTime.fromMillisecondsSinceEpoch(j['finishedAt'] as int),
        mySeat: j['mySeat'] as int,
        myScore: j['myScore'] as int,
        myResult: j['myResult'] as String,
        coinsDelta: j['coinsDelta'] as int,
        players: (j['players'] as List<dynamic>).map((p) => MatchPlayerResult.fromJson(p as Map<String, Object?>)).toList(),
      );

  final int matchId;
  final String game;
  final String mode;
  final bool partnership;
  final DateTime finishedAt;
  final int mySeat;
  final int myScore;
  /// "win" | "lose" | "tie"
  final String myResult;
  final int coinsDelta;
  final List<MatchPlayerResult> players;
}

/// REST client for GET /matches (see backend/src/app.config.ts).
class MatchHistoryApi {
  MatchHistoryApi(String serverUrl) : _base = Uri.parse(serverUrl);

  final Uri _base;

  Future<List<MatchHistoryEntry>> fetch(String idToken, {int limit = 20}) async {
    final uri = _base.replace(path: '/matches', queryParameters: {'limit': '$limit'});
    final res = await http.get(uri, headers: {'Authorization': 'Bearer $idToken'});
    if (res.statusCode != 200) throw Exception('matches fetch failed: HTTP ${res.statusCode}');
    final body = jsonDecode(res.body) as Map<String, Object?>;
    return (body['matches'] as List<dynamic>).map((m) => MatchHistoryEntry.fromJson(m as Map<String, Object?>)).toList();
  }
}
