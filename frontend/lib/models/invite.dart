/// A pending (or just-settled) friend-room invite, as returned by
/// GET /invites and POST /invites/:id/respond (see backend/src/db.ts `Invite`).
class Invite {
  Invite({
    required this.id,
    required this.fromUid,
    required this.fromName,
    required this.fromAvatarId,
    required this.roomId,
    required this.game,
    required this.status,
    required this.createdAt,
  });

  factory Invite.fromJson(Map<String, Object?> j) => Invite(
        id: (j['id'] as num).toInt(),
        fromUid: j['fromUid'] as String,
        fromName: j['fromName'] as String,
        fromAvatarId: j['fromAvatarId'] as String,
        roomId: j['roomId'] as String,
        game: j['game'] as String,
        status: j['status'] as String,
        createdAt: (j['createdAt'] as num).toInt(),
      );

  final int id;
  final String fromUid;
  final String fromName;
  final String fromAvatarId;
  final String roomId;
  final String game;
  /// 'pending' | 'accepted' | 'declined'.
  final String status;
  final int createdAt;
}
