import 'dart:async';
import 'dart:io';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../l10n/dialect.dart';
import '../models/chat_message.dart';
import '../theme/app_theme.dart';

/// Longest voice note accepted - mirrors CHAT_VOICE_MAX_DURATION_MS in
/// shared/src/chat.ts; recording auto-stops and sends once this is hit.
const _kMaxVoiceDurationMs = 30000;
/// Below this, a recording is treated as an accidental tap and discarded
/// instead of sent.
const _kMinVoiceDurationMs = 500;

/// In-room chat: a scrolling message list, the dialect's quick-chat chips,
/// a free-text field, and a mic button for short voice notes (recorded
/// clips broadcast like any other chat message - see handleVoiceChat in
/// backend/src/rooms/TableRoom.ts, not a live voice channel). Opened as a
/// modal bottom sheet from a table screen's AppBar; `chat` is a
/// [ValueListenable] so it keeps rendering new messages live without the
/// caller having to rebuild/reopen the sheet.
class ChatSheet extends StatefulWidget {
  const ChatSheet({
    super.key,
    required this.chat,
    required this.mySeat,
    required this.onSendText,
    required this.onSendQuick,
    required this.onSendVoice,
  });

  final ValueListenable<List<ChatMessage>> chat;
  final int mySeat;
  final ValueChanged<String> onSendText;
  final ValueChanged<String> onSendQuick;
  final void Function(Uint8List audio, int durationMs) onSendVoice;

  @override
  State<ChatSheet> createState() => _ChatSheetState();
}

class _ChatSheetState extends State<ChatSheet> {
  final _controller = TextEditingController();
  final _scrollController = ScrollController();
  final _recorder = AudioRecorder();
  final _player = AudioPlayer();

  bool _recording = false;
  int _recordingElapsedMs = 0;
  Timer? _recordingTicker;
  /// Identifies the currently-playing message (seat+ts), or null if nothing is playing.
  String? _playingKey;

  @override
  void initState() {
    super.initState();
    widget.chat.addListener(_scrollToEndSoon);
    _player.onPlayerComplete.listen((_) {
      if (mounted) setState(() => _playingKey = null);
    });
  }

  @override
  void dispose() {
    widget.chat.removeListener(_scrollToEndSoon);
    _controller.dispose();
    _scrollController.dispose();
    _recordingTicker?.cancel();
    _recorder.dispose();
    _player.dispose();
    super.dispose();
  }

  void _scrollToEndSoon() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scrollController.hasClients) return;
      _scrollController.animateTo(
        _scrollController.position.maxScrollExtent,
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
      );
    });
  }

  void _sendText() {
    final text = _controller.text.trim();
    if (text.isEmpty) return;
    widget.onSendText(text);
    _controller.clear();
  }

  Future<void> _startRecording() async {
    // record's web output isn't a plain file the way IO platforms give one -
    // voice notes are IO-only for now, matching this app's own "web later"
    // scope (see README's phase notes).
    if (kIsWeb) return;
    final granted = await _recorder.hasPermission();
    if (!granted) {
      if (mounted) _showSnack(DialectScope.of(context).ui('table.chat_mic_denied'));
      return;
    }
    final dir = await getTemporaryDirectory();
    final path = '${dir.path}/dinari_voice_${DateTime.now().microsecondsSinceEpoch}.m4a';
    await _recorder.start(
      const RecordConfig(encoder: AudioEncoder.aacLc, bitRate: 32000, sampleRate: 16000, numChannels: 1),
      path: path,
    );
    if (!mounted) return;
    setState(() {
      _recording = true;
      _recordingElapsedMs = 0;
    });
    _recordingTicker = Timer.periodic(const Duration(milliseconds: 100), (_) {
      setState(() => _recordingElapsedMs += 100);
      if (_recordingElapsedMs >= _kMaxVoiceDurationMs) _stopRecording(send: true);
    });
  }

  Future<void> _stopRecording({required bool send}) async {
    _recordingTicker?.cancel();
    _recordingTicker = null;
    final path = await _recorder.stop();
    final durationMs = _recordingElapsedMs;
    if (mounted) {
      setState(() {
        _recording = false;
        _recordingElapsedMs = 0;
      });
    }
    if (path == null) return;
    if (!send || durationMs < _kMinVoiceDurationMs) {
      File(path).delete().ignore();
      return;
    }
    final file = File(path);
    final bytes = await file.readAsBytes();
    file.delete().ignore();
    widget.onSendVoice(bytes, durationMs);
  }

  void _showSnack(String text) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  String _keyFor(ChatMessage m) => '${m.seat}-${m.ts}';

  Future<void> _togglePlay(ChatMessage message) async {
    final key = _keyFor(message);
    if (_playingKey == key) {
      await _player.stop();
      if (mounted) setState(() => _playingKey = null);
      return;
    }
    await _player.stop();
    final audio = message.audio;
    if (audio == null) return;
    if (mounted) setState(() => _playingKey = key);
    await _player.play(BytesSource(audio));
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SizedBox(
        height: MediaQuery.of(context).size.height * 0.7,
        child: Column(
          children: [
            const SizedBox(height: 8),
            Container(width: 40, height: 4, decoration: BoxDecoration(color: AppColors.textMuted, borderRadius: BorderRadius.circular(2))),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Text(d.ui('table.chat'), style: Theme.of(context).textTheme.titleMedium),
            ),
            Expanded(
              child: ValueListenableBuilder<List<ChatMessage>>(
                valueListenable: widget.chat,
                builder: (context, messages, _) {
                  if (messages.isEmpty) {
                    return Center(child: Text(d.ui('table.chat_empty'), style: const TextStyle(color: AppColors.textMuted)));
                  }
                  return ListView.builder(
                    controller: _scrollController,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    itemCount: messages.length,
                    itemBuilder: (context, i) => _ChatBubble(
                      message: messages[i],
                      isMe: messages[i].seat == widget.mySeat,
                      isPlaying: _playingKey == _keyFor(messages[i]),
                      onTogglePlay: () => _togglePlay(messages[i]),
                      d: d,
                    ),
                  );
                },
              ),
            ),
            SizedBox(
              height: 40,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  for (final entry in d.quickChat.entries)
                    Padding(
                      padding: const EdgeInsetsDirectional.only(end: 8),
                      child: ActionChip(label: Text(entry.value), onPressed: () => widget.onSendQuick(entry.key)),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
              child: _recording ? _recordingRow(d) : _inputRow(d),
            ),
          ],
        ),
      ),
    );
  }

  Widget _inputRow(Dialect d) {
    return Row(
      children: [
        Expanded(
          child: TextField(
            controller: _controller,
            decoration: InputDecoration(hintText: d.ui('table.chat_hint')),
            onSubmitted: (_) => _sendText(),
          ),
        ),
        const SizedBox(width: 8),
        if (!kIsWeb) IconButton(onPressed: _startRecording, icon: const Icon(Icons.mic_none)),
        IconButton.filled(onPressed: _sendText, icon: const Icon(Icons.send)),
      ],
    );
  }

  Widget _recordingRow(Dialect d) {
    final seconds = _recordingElapsedMs ~/ 1000;
    return Row(
      children: [
        IconButton(onPressed: () => _stopRecording(send: false), icon: const Icon(Icons.close, color: AppColors.textMuted)),
        const Icon(Icons.fiber_manual_record, color: Colors.redAccent, size: 14),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            '${d.ui('table.chat_recording')} · ${(seconds ~/ 60).toString().padLeft(1, '0')}:${(seconds % 60).toString().padLeft(2, '0')}',
            textDirection: TextDirection.ltr,
            style: const TextStyle(color: AppColors.textPrimary),
          ),
        ),
        IconButton.filled(onPressed: () => _stopRecording(send: true), icon: const Icon(Icons.check)),
      ],
    );
  }
}

class _ChatBubble extends StatelessWidget {
  const _ChatBubble({required this.message, required this.isMe, required this.isPlaying, required this.onTogglePlay, required this.d});

  final ChatMessage message;
  final bool isMe;
  final bool isPlaying;
  final VoidCallback onTogglePlay;
  final Dialect d;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: isMe ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 4),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.72),
        decoration: BoxDecoration(
          color: isMe ? AppColors.gold.withValues(alpha: 0.22) : AppColors.surface,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!isMe) Text(message.name, style: const TextStyle(color: AppColors.gold, fontSize: 11, fontWeight: FontWeight.w600)),
            if (message.kind == 'voice') _voiceRow(context) else Text(_text(), style: const TextStyle(color: AppColors.textPrimary)),
          ],
        ),
      ),
    );
  }

  String _text() => message.kind == 'quick' ? d.quickChat[message.body] ?? message.body : message.body;

  Widget _voiceRow(BuildContext context) {
    final seconds = (message.durationMs ?? 0) ~/ 1000;
    final label = '0:${seconds.toString().padLeft(2, '0')}';
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        InkWell(
          onTap: onTogglePlay,
          borderRadius: BorderRadius.circular(20),
          child: Icon(isPlaying ? Icons.pause_circle_filled : Icons.play_circle_fill, color: AppColors.gold, size: 32),
        ),
        const SizedBox(width: 8),
        Icon(Icons.graphic_eq, color: AppColors.textMuted, size: 18),
        const SizedBox(width: 6),
        Text(label, textDirection: TextDirection.ltr, style: const TextStyle(color: AppColors.textPrimary, fontSize: 12)),
      ],
    );
  }
}
