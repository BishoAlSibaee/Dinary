import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import '../models/table_view.dart';
import '../net/colyseus_client.dart';
import '../net/message_types.dart' as msg;

/// Live voice chat over WebRTC: a full mesh (every seated human connects
/// directly to every other seated human, up to 3 peer connections at a
/// 4-seat table), STUN-only (no TURN server - a deliberate cost/complexity
/// trade-off), auto-connecting once the table reaches `TableView.isReady`.
/// Bots never get a peer connection - they have no audio.
///
/// Signaling (SDP offers/answers, ICE candidates) is relayed through the
/// table room itself: `ClientMessage.rtcSignal` out, `ServerMessage.rtcSignal`
/// in - see `handleRtcSignal` in backend/src/rooms/TableRoom.ts. The server
/// never looks inside the payload, it only forwards it to the named seat.
///
/// Glare avoidance needs no extra messages: the lower-numbered seat always
/// sends the offer, the higher-numbered seat always waits for one - both
/// sides agree on this from the same `TableView.seats` without negotiating.
class VoiceChatManager {
  VoiceChatManager({required this.room});

  final ColyseusRoom room;

  /// True once the local mic has been muted by the user. Starts unmuted.
  final ValueNotifier<bool> muted = ValueNotifier<bool>(false);
  /// True once at least one peer connection is fully connected - just enough
  /// signal for a small "صوت متصل" indicator, not per-peer detail.
  final ValueNotifier<bool> connected = ValueNotifier<bool>(false);

  MediaStream? _localStream;
  bool _localStreamFailed = false;
  final Map<int, RTCPeerConnection> _peers = {};
  final Map<int, List<RTCIceCandidate>> _pendingCandidates = {};
  bool _disposed = false;

  static const Map<String, Object> _iceConfig = {
    'iceServers': [
      {'urls': 'stun:stun.l.google.com:19302'},
    ],
  };

  /// Called with every fresh `TableView` - reconciles which seats we should
  /// have a peer connection with right now (every other occupied, non-bot
  /// seat, only once the table is `ready`) and tears down any that no longer apply.
  Future<void> handleTableView(TableView view) async {
    if (_disposed) return;

    final desired = view.isReady
        ? view.seats.where((s) => s.occupied && !s.isBot && s.seat != view.mySeat).map((s) => s.seat).toSet()
        : <int>{};

    for (final seat in _peers.keys.toList()) {
      if (!desired.contains(seat)) await _closePeer(seat, notify: false);
    }

    for (final seat in desired) {
      if (_peers.containsKey(seat)) continue;
      if (view.mySeat < seat) {
        await _startOffer(seat);
      }
      // Otherwise wait for their offer (handled lazily in handleSignal).
    }

    connected.value = _peers.values.any((pc) => pc.connectionState == RTCPeerConnectionState.RTCPeerConnectionStateConnected);
  }

  /// Feed in a raw `ServerMessage.rtcSignal` payload: `{from, data}`.
  Future<void> handleSignal(Map<String, Object?> envelope) async {
    if (_disposed) return;
    final from = (envelope['from'] as num?)?.toInt();
    final data = (envelope['data'] as Map?)?.cast<String, Object?>();
    if (from == null || data == null) return;
    final kind = data['kind'] as String?;

    switch (kind) {
      case 'offer':
        await _handleOffer(from, data['sdp'] as String);
      case 'answer':
        await _handleAnswer(from, data['sdp'] as String);
      case 'ice_candidate':
        await _handleIceCandidate(from, data);
      case 'bye':
        await _closePeer(from, notify: false);
    }
  }

  Future<void> toggleMute() async {
    muted.value = !muted.value;
    final enabled = !muted.value;
    for (final track in _localStream?.getAudioTracks() ?? const <MediaStreamTrack>[]) {
      track.enabled = enabled;
    }
  }

  Future<void> dispose() async {
    _disposed = true;
    for (final seat in _peers.keys.toList()) {
      await _closePeer(seat, notify: true);
    }
    for (final track in _localStream?.getAudioTracks() ?? const <MediaStreamTrack>[]) {
      await track.stop();
    }
    await _localStream?.dispose();
    _localStream = null;
    muted.dispose();
    connected.dispose();
  }

  // --- Internals --------------------------------------------------------

  Future<MediaStream?> _ensureLocalStream() async {
    if (_localStream != null || _localStreamFailed) return _localStream;
    try {
      _localStream = await navigator.mediaDevices.getUserMedia({'audio': true, 'video': false});
      if (muted.value) {
        for (final track in _localStream!.getAudioTracks()) {
          track.enabled = false;
        }
      }
    } catch (e) {
      // No mic, or the user denied the permission prompt: voice chat quietly
      // stays off for this session - the rest of the table still works fine.
      _localStreamFailed = true;
      debugPrint('voice chat unavailable: $e');
    }
    return _localStream;
  }

  Future<RTCPeerConnection> _ensurePeer(int seat) async {
    final existing = _peers[seat];
    if (existing != null) return existing;

    final pc = await createPeerConnection(_iceConfig);
    _peers[seat] = pc;

    pc.onIceCandidate = (candidate) {
      if (candidate.candidate == null) return;
      _send(seat, {
        'kind': 'ice_candidate',
        'candidate': candidate.candidate,
        'sdpMid': candidate.sdpMid,
        'sdpMLineIndex': candidate.sdpMLineIndex,
      });
    };
    pc.onConnectionState = (_) {
      connected.value = _peers.values.any((p) => p.connectionState == RTCPeerConnectionState.RTCPeerConnectionStateConnected);
    };

    final stream = await _ensureLocalStream();
    if (stream != null) {
      for (final track in stream.getAudioTracks()) {
        await pc.addTrack(track, stream);
      }
    }
    return pc;
  }

  Future<void> _startOffer(int seat) async {
    final pc = await _ensurePeer(seat);
    final offer = await pc.createOffer({});
    await pc.setLocalDescription(offer);
    _send(seat, {'kind': 'offer', 'sdp': offer.sdp});
  }

  Future<void> _handleOffer(int seat, String sdp) async {
    final pc = await _ensurePeer(seat);
    await pc.setRemoteDescription(RTCSessionDescription(sdp, 'offer'));
    await _flushPendingCandidates(seat, pc);
    final answer = await pc.createAnswer({});
    await pc.setLocalDescription(answer);
    _send(seat, {'kind': 'answer', 'sdp': answer.sdp});
  }

  Future<void> _handleAnswer(int seat, String sdp) async {
    final pc = _peers[seat];
    if (pc == null) return; // stale answer for a connection we already tore down
    await pc.setRemoteDescription(RTCSessionDescription(sdp, 'answer'));
    await _flushPendingCandidates(seat, pc);
  }

  Future<void> _handleIceCandidate(int seat, Map<String, Object?> data) async {
    final candidate = RTCIceCandidate(
      data['candidate'] as String?,
      data['sdpMid'] as String?,
      (data['sdpMLineIndex'] as num?)?.toInt(),
    );
    final pc = _peers[seat];
    // Buffer candidates that arrive before the offer/answer that creates the
    // connection and sets a remote description - addCandidate would throw otherwise.
    if (pc == null || await pc.getRemoteDescription() == null) {
      (_pendingCandidates[seat] ??= []).add(candidate);
      return;
    }
    await pc.addCandidate(candidate);
  }

  Future<void> _flushPendingCandidates(int seat, RTCPeerConnection pc) async {
    final pending = _pendingCandidates.remove(seat);
    if (pending == null) return;
    for (final candidate in pending) {
      await pc.addCandidate(candidate);
    }
  }

  Future<void> _closePeer(int seat, {required bool notify}) async {
    final pc = _peers.remove(seat);
    _pendingCandidates.remove(seat);
    if (pc == null) return;
    if (notify) _send(seat, {'kind': 'bye'});
    await pc.close();
    await pc.dispose();
  }

  void _send(int toSeat, Map<String, Object?> data) {
    room.send(msg.ClientMessage.rtcSignal, {'to': toSeat, 'data': data});
  }
}
