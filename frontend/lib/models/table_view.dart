/// Dart mirrors of the TableView / GameEvent contracts in /shared/src.
/// Keep these in sync with the TypeScript definitions.
library;

class SeatView {
  SeatView({
    required this.seat,
    required this.occupied,
    required this.isBot,
    required this.name,
    required this.connected,
    required this.team,
  });

  factory SeatView.fromJson(Map<String, Object?> j) => SeatView(
        seat: (j['seat'] as num).toInt(),
        occupied: j['occupied'] as bool? ?? false,
        isBot: j['isBot'] as bool? ?? false,
        name: j['name'] as String? ?? '',
        connected: j['connected'] as bool? ?? false,
        team: (j['team'] as num?)?.toInt(),
      );

  final int seat;
  final bool occupied;
  final bool isBot;
  final String name;
  final bool connected;
  final int? team;
}

class TableView {
  TableView({
    required this.roomId,
    required this.game,
    required this.mode,
    required this.partnership,
    required this.phase,
    required this.mySeat,
    required this.seats,
  });

  factory TableView.fromJson(Map<String, Object?> j) => TableView(
        roomId: j['roomId'] as String,
        game: j['game'] as String,
        mode: j['mode'] as String,
        partnership: j['partnership'] as bool? ?? false,
        phase: j['phase'] as String,
        mySeat: (j['mySeat'] as num).toInt(),
        seats: (j['seats'] as List)
            .map((s) => SeatView.fromJson((s as Map).cast<String, Object?>()))
            .toList(),
      );

  final String roomId;
  final String game;
  final String mode;
  final bool partnership;
  final String phase;
  final int mySeat;
  final List<SeatView> seats;

  bool get isReady => phase == 'ready';

  /// Seat at a position relative to me: 0 = me (bottom), 1 = right, 2 = across, 3 = left.
  SeatView relative(int offset) => seats[(mySeat + offset) % seats.length];
}

class GameEvent {
  GameEvent({required this.key, this.params = const {}, this.seat});

  factory GameEvent.fromJson(Map<String, Object?> j) => GameEvent(
        key: j['key'] as String,
        params: (j['params'] as Map?)?.cast<String, Object?>() ?? const {},
        seat: (j['seat'] as num?)?.toInt(),
      );

  final String key;
  final Map<String, Object?> params;
  final int? seat;
}
