import 'package:flutter/material.dart';

import '../l10n/dialect.dart';
import '../voice/voice_chat_manager.dart';

/// AppBar mic toggle for live voice chat - shown once the table is full and
/// a [VoiceChatManager] exists. A small gold dot marks when at least one
/// peer is actually connected, so a quiet table doesn't look broken.
class VoiceMuteButton extends StatelessWidget {
  const VoiceMuteButton({super.key, required this.voice});

  final VoiceChatManager voice;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    return ValueListenableBuilder<bool>(
      valueListenable: voice.muted,
      builder: (context, muted, _) => ValueListenableBuilder<bool>(
        valueListenable: voice.connected,
        builder: (context, connected, _) => Badge(
          smallSize: 8,
          backgroundColor: const Color(0xFF3FB950), // same "connected" green as SeatBadge's status dot
          isLabelVisible: connected && !muted,
          child: IconButton(
            tooltip: d.ui(muted ? 'table.unmute' : 'table.mute'),
            icon: Icon(muted ? Icons.mic_off : Icons.mic),
            onPressed: voice.toggleMute,
          ),
        ),
      ),
    );
  }
}
