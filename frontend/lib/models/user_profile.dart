/// Dart mirror of UserProfile in backend/src/db.ts.
class UserProfile {
  UserProfile({
    required this.uid,
    required this.phoneNumber,
    required this.displayName,
    required this.country,
    required this.avatarId,
    required this.email,
    required this.balance,
    required this.dialect,
  });

  factory UserProfile.fromJson(Map<String, Object?> j) => UserProfile(
        uid: j['uid'] as String,
        phoneNumber: j['phoneNumber'] as String?,
        displayName: j['displayName'] as String? ?? '',
        country: j['country'] as String? ?? '',
        avatarId: j['avatarId'] as String? ?? kDefaultAvatarId,
        email: j['email'] as String?,
        balance: j['balance'] as int? ?? 0,
        dialect: j['dialect'] as String?,
      );

  final String uid;
  final String? phoneNumber;
  final String displayName;
  final String country;
  final String avatarId;
  final String? email;
  /// Virtual in-game currency - no real-money value or purchase path yet.
  final int balance;
  /// Explicit dialect override (see PUT /dialect); null means auto-detect
  /// from `country` instead (see dialect_detection.dart).
  final String? dialect;
}

const kDefaultAvatarId = 'diamond';
