import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../config.dart';
import '../l10n/dialect.dart';
import '../models/chat_message.dart';
import '../models/playing_card.dart';
import '../models/table_view.dart';
import '../models/tarneeb41_view.dart';
import '../net/colyseus_client.dart';
import '../net/message_types.dart' as msg;
import '../theme/app_theme.dart';
import '../voice/voice_chat_manager.dart';
import '../widgets/card_widget.dart';
import '../widgets/chat_sheet.dart';
import '../widgets/friends_room_code.dart';
import '../widgets/hand_score_dialog.dart';
import '../widgets/seat_badge.dart';
import '../widgets/tarneeb41_panel.dart';
import '../widgets/voice_mute_button.dart';

/// Joins a table room and renders what the server sends. The client only
/// displays state; every rule decision is made on the server.
class TableScreen extends StatefulWidget {
  const TableScreen({
    super.key,
    required this.serverUrl,
    required this.options,
    this.joinMode = JoinMode.create,
    this.roomId,
  });

  final String serverUrl;
  final Map<String, Object?> options;
  final JoinMode joinMode;
  /// The room code to join; required when [joinMode] is [JoinMode.joinById].
  final String? roomId;

  @override
  State<TableScreen> createState() => _TableScreenState();
}

class _TableScreenState extends State<TableScreen> {
  ColyseusRoom? _room;
  TableView? _view;
  Tarneeb41View? _hand;
  Object? _error;
  bool _scoreDialogOpen = false;
  VoiceChatManager? _voice;
  final _chat = ValueNotifier<List<ChatMessage>>([]);
  final _unreadChat = ValueNotifier<int>(0);
  bool _chatOpen = false;

  @override
  void initState() {
    super.initState();
    _connect();
  }

  Future<void> _connect() async {
    try {
      final room = await ColyseusClient(widget.serverUrl).join(
        widget.joinMode,
        widget.joinMode == JoinMode.joinById ? widget.roomId! : tableRoomName,
        widget.options,
      );
      if (!mounted) {
        await room.leave();
        return;
      }
      _voice = VoiceChatManager(room: room);
      room
        ..onMessage(msg.ServerMessage.table, (m) {
          final view = TableView.fromJson(_asMap(m));
          setState(() => _view = view);
          _voice?.handleTableView(view);
        })
        ..onMessage(msg.ServerMessage.rtcSignal, (m) => _voice?.handleSignal(_asMap(m)))
        ..onMessage(msg.ServerMessage.hand, (m) => _handleHand(Tarneeb41View.fromJson(_asMap(m))))
        ..onMessage(msg.ServerMessage.chat, (m) {
          final message = ChatMessage.fromJson(_asMap(m));
          _chat.value = [..._chat.value, message];
          if (!_chatOpen) {
            _unreadChat.value++;
            _notifyIncomingChat(message);
          }
        })
        // Not shown anymore (the join/sit-down log wasted screen space) -
        // still drained here so unhandled messages don't pile up in the client.
        ..onMessage(msg.ServerMessage.event, (_) {})
        ..onMessage(msg.ServerMessage.error, (m) => debugPrint('server error: $m'))
        ..onLeave = (_) {
          if (mounted && _room != null) setState(() => _error ??= 'disconnected');
        };
      setState(() => _room = room);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  static Map<String, Object?> _asMap(Object? m) => (m as Map).cast<String, Object?>();

  /// The running total score is only shown as a one-off dialog when a hand
  /// ends - not pinned next to each seat - so this shows/hides it on the
  /// 'hand_over' phase edges instead of just storing `view`.
  void _handleHand(Tarneeb41View view) {
    final wasHandOver = _hand?.phase == 'hand_over';
    final isHandOver = view.phase == 'hand_over';
    setState(() => _hand = view);

    if (isHandOver && !wasHandOver && _view != null) {
      _scoreDialogOpen = true;
      showDialog<void>(
        context: context,
        builder: (_) => HandScoreDialog(hand: view, seats: _view!.seats),
      ).whenComplete(() => _scoreDialogOpen = false);
    } else if (!isHandOver && wasHandOver && _scoreDialogOpen) {
      Navigator.of(context).pop();
      _scoreDialogOpen = false;
    }
  }

  void _placeBid(int value) => _room?.send(msg.ClientMessage.placeBid, value);

  void _playCard(PlayingCard card) => _room?.send(msg.ClientMessage.playCard, card.id);

  /// A brief toast for a message that arrives while the chat sheet is closed
  /// - the unread badge alone is easy to miss mid-game, and this doesn't
  /// interrupt play the way a dialog would.
  void _notifyIncomingChat(ChatMessage message) {
    if (!mounted || _view != null && message.seat == _view!.mySeat) return;
    final d = DialectScope.of(context);
    final text = switch (message.kind) {
      'quick' => d.quickChat[message.body] ?? message.body,
      'voice' => d.ui('table.chat_voice_preview'),
      _ => message.body,
    };
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('${message.name}: $text'),
        action: SnackBarAction(label: d.ui('table.chat'), onPressed: _openChat),
      ),
    );
  }

  void _sendChatText(String text) => _room?.send(msg.ClientMessage.sendChat, {'kind': 'text', 'text': text});

  void _sendChatQuick(String key) => _room?.send(msg.ClientMessage.sendChat, {'kind': 'quick', 'key': key});

  void _sendChatVoice(Uint8List audio, int durationMs) =>
      _room?.send(msg.ClientMessage.sendChat, {'kind': 'voice', 'audio': audio, 'durationMs': durationMs});

  void _openChat() {
    final view = _view;
    if (view == null) return;
    _chatOpen = true;
    _unreadChat.value = 0;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => ChatSheet(
        chat: _chat,
        mySeat: view.mySeat,
        onSendText: _sendChatText,
        onSendQuick: _sendChatQuick,
        onSendVoice: _sendChatVoice,
      ),
    ).whenComplete(() => _chatOpen = false);
  }

  @override
  void dispose() {
    final room = _room;
    _room = null;
    room?.leave();
    _voice?.dispose();
    _chat.dispose();
    _unreadChat.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final view = _view;

    return Scaffold(
      appBar: AppBar(
        title: Text(d.ui('game.tarneeb41')),
        actions: [
          if (view != null && view.isReady && _voice != null) VoiceMuteButton(voice: _voice!),
          if (view != null)
            ValueListenableBuilder<int>(
              valueListenable: _unreadChat,
              builder: (context, count, child) => Badge(label: Text('$count'), isLabelVisible: count > 0, child: child),
              child: IconButton(
                tooltip: d.ui('table.chat'),
                icon: const Icon(Icons.chat_bubble_outline),
                onPressed: _openChat,
              ),
            ),
          IconButton(
            tooltip: d.ui('table.leave'),
            icon: const Icon(Icons.logout),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ),
      body: _error != null
          ? _Message(
              icon: Icons.wifi_off,
              text: d.ui(widget.joinMode == JoinMode.joinById ? 'friends.invalid_code' : 'table.connection_error'),
              detail: '$_error',
            )
          : view == null
              ? _Message(icon: Icons.hourglass_top, text: d.ui('table.connecting'), busy: true)
              : Column(
                  children: [
                    if (_hand?.trump != null) _TrumpBanner(trump: _hand!.trump!),
                    Expanded(child: _Felt(view: view, hand: _hand, serverUrl: widget.serverUrl)),
                    if (_hand != null) Tarneeb41Panel(view: _hand!, onBid: _placeBid, onPlayCard: _playCard),
                  ],
                ),
    );
  }
}

/// The green table with the four seats placed relative to the local player,
/// and - once a hand exists - the trump suit and the trick in progress.
class _Felt extends StatelessWidget {
  const _Felt({required this.view, required this.hand, required this.serverUrl});

  final TableView view;
  final Tarneeb41View? hand;
  final String serverUrl;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final hand = this.hand;

    return Container(
      margin: const EdgeInsets.all(12),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(36),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppColors.rimLight, AppColors.rimDark],
        ),
        boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 16, offset: Offset(0, 8))],
      ),
      child: Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(28),
          border: Border.all(color: AppColors.goldDark, width: 1.5),
          gradient: const RadialGradient(
            colors: [AppColors.tableCenter, AppColors.tableEdge],
            radius: 0.9,
          ),
        ),
        child: Stack(
          children: [
            if (hand == null) Center(child: _tableStatus(context, d)),
            if (hand != null)
              for (final played in hand.currentTrick)
                // Positioned by the seat that played it - not by play order -
                // so each card sits in front of the player who threw it.
                // `enabled: true` (the default): this isn't a legality state,
                // it's a card already lying on the table and should look
                // like a normal, fully visible card, not a "disabled" one.
                Align(
                  alignment: _trickCardAlignment(_relativeOffset(played.seat)),
                  child: CardWidget(card: played.card),
                ),
            // Directional alignments follow the reading direction; in RTL,
            // centerStart is the right side, matching the next seat in play order.
            Align(alignment: Alignment.bottomCenter, child: _seat(0, isMe: true)),
            Align(alignment: AlignmentDirectional.centerStart, child: _seat(1)),
            Align(alignment: Alignment.topCenter, child: _seat(2)),
            Align(alignment: AlignmentDirectional.centerEnd, child: _seat(3)),
          ],
        ),
      ),
    );
  }

  /// 0 = me, 1 = right, 2 = across, 3 = left - same convention as `TableView.relative`.
  int _relativeOffset(int seat) => (seat - view.mySeat + 4) % 4;

  /// Between the centre and that seat's badge - close enough to clearly
  /// belong to that player, but far enough in that it never sits behind the
  /// (now taller, with name/bid/card-fan) seat badge on a small screen.
  AlignmentGeometry _trickCardAlignment(int offset) => switch (offset) {
        0 => const Alignment(0, 0.35),
        1 => const AlignmentDirectional(-0.4, 0),
        2 => const Alignment(0, -0.18),
        _ => const AlignmentDirectional(0.4, 0),
      };

  Widget _seat(int offset, {bool isMe = false}) {
    final seatView = view.relative(offset);
    final h = hand;
    return SeatBadge(
      seat: seatView,
      isMe: isMe,
      summary: h?.seatSummary(seatView.seat),
      isTurn: h != null && (h.nextToBid == seatView.seat || h.turnToPlay == seatView.seat),
      towardEdge: offset == 2, // the seat across the table, aligned to the top
    );
  }

  Widget _tableStatus(BuildContext context, Dialect d) {
    if (view.mode == 'friends' && !view.isReady) {
      return FriendsRoomCode(roomId: view.roomId, hostName: view.relative(0).name, serverUrl: serverUrl, game: 'tarneeb41');
    }
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(
          view.isReady ? Icons.check_circle : Icons.hourglass_top,
          color: AppColors.textPrimary.withValues(alpha: 0.8),
          size: 36,
        ),
        const SizedBox(height: 8),
        Text(
          d.ui(view.isReady ? 'table.ready' : 'table.waiting'),
          style: AppTheme.heading(fontSize: 18, color: AppColors.textPrimary),
        ),
      ],
    );
  }

}

/// The trump indicator, shown just below the page's main title (not on the
/// felt itself, where it competed for space with the trick in progress).
class _TrumpBanner extends StatelessWidget {
  const _TrumpBanner({required this.trump});

  /// Raw suit id from the server ("hearts", "spades", "diamonds", "clubs").
  final String trump;

  @override
  Widget build(BuildContext context) {
    final d = DialectScope.of(context);
    final suit = suitFromJson(trump);
    final ink = suitIsRed(suit) ? AppColors.cardInkRed : AppColors.textPrimary;
    return Container(
      width: double.infinity,
      color: AppColors.surface,
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text('${d.ui('table.trump_now')}: ', style: const TextStyle(color: AppColors.textMuted, fontSize: 14)),
          Text(suitSymbol(suit), style: TextStyle(color: ink, fontSize: 20, fontWeight: FontWeight.bold)),
          const SizedBox(width: 4),
          Text(d.suit(trump), style: AppTheme.heading(fontSize: 16, color: AppColors.gold, fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.icon, required this.text, this.detail, this.busy = false});

  final IconData icon;
  final String text;
  final String? detail;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            busy ? const CircularProgressIndicator() : Icon(icon, size: 48),
            const SizedBox(height: 16),
            Text(text, style: Theme.of(context).textTheme.titleMedium),
            if (detail != null) ...[
              const SizedBox(height: 8),
              Text(detail!, textDirection: TextDirection.ltr, style: Theme.of(context).textTheme.bodySmall),
            ],
          ],
        ),
      ),
    );
  }
}
