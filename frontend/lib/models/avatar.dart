import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// A small preset avatar set (icon + color) picked by id - no photo upload,
/// keeps profile setup to a single screen with no file storage needed.
class AvatarOption {
  const AvatarOption(this.id, this.icon, this.color);

  final String id;
  final IconData icon;
  final Color color;
}

const List<AvatarOption> kAvatarOptions = [
  AvatarOption('diamond', Icons.diamond, AppColors.gold),
  AvatarOption('spade', Icons.spa, AppColors.textPrimary),
  AvatarOption('club', Icons.eco, Color(0xFF6FA36F)),
  AvatarOption('heart', Icons.favorite, AppColors.cardInkRed),
  AvatarOption('star', Icons.star, Color(0xFFE8C547)),
  AvatarOption('crown', Icons.workspace_premium, Color(0xFFC9A227)),
  AvatarOption('robot', Icons.smart_toy, Color(0xFF7FA7C9)),
  AvatarOption('cat', Icons.pets, Color(0xFFB98868)),
];

AvatarOption avatarById(String id) => kAvatarOptions.firstWhere((a) => a.id == id, orElse: () => kAvatarOptions.first);
