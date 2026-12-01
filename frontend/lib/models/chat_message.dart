import 'dart:typed_data';

/// Dart mirror of ChatMessage in /shared/src/chat.ts.
class ChatMessage {
  ChatMessage({required this.seat, required this.name, required this.kind, required this.body, required this.ts, this.audio, this.durationMs});

  factory ChatMessage.fromJson(Map<String, Object?> j) => ChatMessage(
        seat: (j['seat'] as num).toInt(),
        name: j['name'] as String? ?? '',
        kind: j['kind'] as String? ?? 'text',
        body: j['body'] as String? ?? '',
        ts: (j['ts'] as num?)?.toInt() ?? 0,
        audio: j['audio'] as Uint8List?,
        durationMs: (j['durationMs'] as num?)?.toInt(),
      );

  final int seat;
  final String name;
  /// "text" (free text, `body` shown as-is), "quick" (`body` is a dialect key
  /// like "chat.hello" - resolve it via `Dialect.quickChat`), or "voice"
  /// (`body` is empty; the clip is in `audio`/`durationMs`).
  final String kind;
  final String body;
  final int ts;
  /// Present only for kind "voice": the encoded audio clip (AAC/M4A).
  final Uint8List? audio;
  /// Present only for kind "voice".
  final int? durationMs;
}
