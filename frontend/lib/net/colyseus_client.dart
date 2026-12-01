import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';

import 'msgpack.dart';

/// Colyseus 0.18 wire protocol codes (subset used by this client).
/// Mirrors `Protocol` in @colyseus/shared-types.
abstract final class Protocol {
  static const joinRoom = 10;
  static const error = 11;
  static const leaveRoom = 12;
  static const roomData = 13;

  /// Low 5 bits hold the code; high bits are modifier flags.
  static const codeMask = 0x1f;
}

/// Which matchmaking call a table screen should use to enter a room.
enum JoinMode { create, joinOrCreate, joinById }

class MatchMakeException implements Exception {
  MatchMakeException(this.message, [this.code]);
  final String message;
  final int? code;

  @override
  String toString() => 'MatchMakeException($code): $message';
}

/// Minimal pure-Dart Colyseus client.
///
/// The Dinari server sends all game data as msgpack messages (no schema state,
/// because card hands are private per player), so this client only implements
/// HTTP matchmaking, the join handshake and ROOM_DATA messages.
class ColyseusClient {
  ColyseusClient(String endpoint) : endpoint = Uri.parse(endpoint);

  /// HTTP(S) base URL of the server, e.g. http://localhost:2567
  final Uri endpoint;

  Future<ColyseusRoom> create(String roomName, [Map<String, Object?> options = const {}]) =>
      _matchMake('create', roomName, options);

  Future<ColyseusRoom> joinOrCreate(String roomName, [Map<String, Object?> options = const {}]) =>
      _matchMake('joinOrCreate', roomName, options);

  Future<ColyseusRoom> joinById(String roomId, [Map<String, Object?> options = const {}]) =>
      _matchMake('joinById', roomId, options);

  /// Dispatches to [create], [joinOrCreate] or [joinById] by [mode] - lets a
  /// screen stay agnostic to which matchmaking flow (solo, random, friends
  /// create/join) put it there. `roomIdOrName` is the room code for
  /// [JoinMode.joinById], otherwise the room name.
  Future<ColyseusRoom> join(JoinMode mode, String roomIdOrName, [Map<String, Object?> options = const {}]) {
    switch (mode) {
      case JoinMode.create:
        return create(roomIdOrName, options);
      case JoinMode.joinOrCreate:
        return joinOrCreate(roomIdOrName, options);
      case JoinMode.joinById:
        return joinById(roomIdOrName, options);
    }
  }

  Future<ColyseusRoom> _matchMake(String method, String roomName, Map<String, Object?> options) async {
    final url = endpoint.replace(path: '${_basePath}matchmake/$method/$roomName');
    final res = await http.post(
      url,
      headers: {'Accept': 'application/json', 'Content-Type': 'application/json'},
      body: jsonEncode(options),
    );

    final Map<String, dynamic> body;
    try {
      body = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {
      throw MatchMakeException('HTTP ${res.statusCode}: ${res.body}');
    }
    if (res.statusCode >= 400 || body.containsKey('error')) {
      throw MatchMakeException('${body['error'] ?? body['message'] ?? res.body}', body['code'] as int?);
    }

    final room = ColyseusRoom._(
      name: body['name'] as String? ?? roomName,
      roomId: body['roomId'] as String,
      sessionId: body['sessionId'] as String,
    );
    await room._connect(_wsUri(body));
    return room;
  }

  String get _basePath => endpoint.path.endsWith('/') ? endpoint.path : '${endpoint.path}/';

  /// `ws(s)://host/<processId>/<roomId>?sessionId=...` (same layout as the JS SDK).
  Uri _wsUri(Map<String, dynamic> seat) {
    final scheme = endpoint.scheme == 'https' ? 'wss' : 'ws';
    final processId = seat['processId'];
    final roomId = seat['roomId'];
    final path = processId != null ? '$processId/$roomId' : '$roomId';
    final sessionId = seat['sessionId'] as String;
    final publicAddress = seat['publicAddress'] as String?;
    if (publicAddress != null && publicAddress.isNotEmpty) {
      return Uri.parse('$scheme://$publicAddress/$path?sessionId=$sessionId');
    }
    return endpoint.replace(
      scheme: scheme,
      path: '$_basePath$path',
      queryParameters: {'sessionId': sessionId},
    );
  }
}

typedef MessageHandler = void Function(Object? message);

class ColyseusRoom {
  ColyseusRoom._({required this.name, required this.roomId, required this.sessionId});

  final String name;
  final String roomId;
  final String sessionId;
  String? reconnectionToken;

  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _sub;
  final Map<String, List<MessageHandler>> _handlers = {};
  final List<({String type, Object? message})> _pending = [];
  final _joined = Completer<void>();
  bool _left = false;

  /// Called once when the connection closes (code may be null on web).
  void Function(int? code)? onLeave;

  /// Called when the server reports an error for this room.
  void Function(int code, String message)? onError;

  bool get isConnected => _joined.isCompleted && !_left;

  /// Registers a handler for a server message type ('*' catches unhandled types).
  /// Messages that arrived before any matching handler existed are replayed to it.
  /// Returns an unsubscribe callback.
  void Function() onMessage(String type, MessageHandler handler) {
    _handlers.putIfAbsent(type, () => []).add(handler);
    final replay = _pending.where((p) => type == '*' || p.type == type).toList();
    _pending.removeWhere(replay.contains);
    for (final p in replay) {
      handler(p.message);
    }
    return () => _handlers[type]?.remove(handler);
  }

  /// ROOM_DATA layout: [13][msgpack type][msgpack payload?]
  void send(String type, [Object? message]) {
    final enc = MsgPackEncoder()..write(type);
    if (message != null) enc.write(message);
    final payload = enc.toBytes();
    final frame = Uint8List(payload.length + 1)
      ..[0] = Protocol.roomData
      ..setRange(1, payload.length + 1, payload);
    _channel?.sink.add(frame);
  }

  /// Leaves the room gracefully (the server frees the seat immediately).
  Future<void> leave() async {
    if (_left) return;
    _channel?.sink.add(Uint8List.fromList([Protocol.leaveRoom]));
    await Future<void>.delayed(const Duration(milliseconds: 50));
    await _close(null);
  }

  Future<void> _connect(Uri uri) async {
    final channel = WebSocketChannel.connect(uri);
    _channel = channel;
    await channel.ready;
    _sub = channel.stream.listen(
      _onFrame,
      onError: (Object e) {
        if (!_joined.isCompleted) _joined.completeError(e);
        _close(null);
      },
      onDone: () => _close(channel.closeCode),
    );
    return _joined.future.timeout(const Duration(seconds: 10));
  }

  void _onFrame(dynamic data) {
    final Uint8List bytes;
    if (data is Uint8List) {
      bytes = data;
    } else if (data is ByteBuffer) {
      bytes = data.asUint8List();
    } else if (data is List<int>) {
      bytes = Uint8List.fromList(data);
    } else {
      return; // Text frames are not part of the protocol.
    }
    if (bytes.isEmpty) return;

    switch (bytes[0] & Protocol.codeMask) {
      case Protocol.joinRoom:
        _handleJoin(bytes);
      case Protocol.error:
        final dec = MsgPackDecoder(bytes, 1);
        final code = dec.read() as int? ?? 0;
        final message = dec.hasMore ? '${dec.read()}' : '';
        onError?.call(code, message);
        if (!_joined.isCompleted) _joined.completeError(MatchMakeException(message, code));
      case Protocol.leaveRoom:
        _close(null);
      case Protocol.roomData:
        final dec = MsgPackDecoder(bytes, 1);
        final type = '${dec.read()}';
        _dispatch(type, dec.hasMore ? dec.read() : null);
      default:
        // State sync, ping and input codes are unused by Dinari.
        break;
    }
  }

  /// JOIN_ROOM layout: [10][rt-len u8][reconnection token][serializer-len u8][serializer]...
  /// The client confirms the join by echoing a single JOIN_ROOM byte.
  void _handleJoin(Uint8List bytes) {
    final rtLen = bytes[1];
    reconnectionToken = utf8.decode(bytes.sublist(2, 2 + rtLen));
    _channel?.sink.add(Uint8List.fromList([Protocol.joinRoom]));
    if (!_joined.isCompleted) _joined.complete();
  }

  void _dispatch(String type, Object? message) {
    final handlers = _handlers[type] ?? _handlers['*'];
    if (handlers == null || handlers.isEmpty) {
      // The server may send messages right after the join handshake,
      // before the caller has had a chance to register handlers.
      _pending.add((type: type, message: message));
      return;
    }
    for (final h in List.of(handlers)) {
      h(message);
    }
  }

  Future<void> _close(int? code) async {
    if (_left) return;
    _left = true;
    await _sub?.cancel();
    await _channel?.sink.close();
    onLeave?.call(code);
  }
}
