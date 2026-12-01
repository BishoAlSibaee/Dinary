import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Dinari's visual identity: "Royal Navy & Gold", built directly from the
/// Dinari crest logo (a gold baroque-scrollwork shield with a crown, on deep
/// navy, enclosing the four suits around a gold "D") - a premium royal
/// card-table look, not the earlier green-felt/mahogany-wood casino palette.
/// One deliberate dark theme is used throughout (no light/dark toggle): that
/// fits a card-table game the same way a physical casino table doesn't
/// switch to "light mode". Palette sampled from the actual logo file at
/// `assets/branding/logo.jpg`.
abstract final class AppColors {
  // Backgrounds - deep indigo navy, not neutral grey or black.
  static const background = Color(0xFF0B1730);
  static const surface = Color(0xFF13284D);
  static const surfaceHigh = Color(0xFF1C3660);

  // Gold - primary accent, CTAs, highlights, trim (warm antique gold, not a flat bright yellow).
  static const gold = Color(0xFFD9B06B);
  static const goldLight = Color(0xFFF2D9A6);
  static const goldDark = Color(0xFF8C6A33);
  static const onGold = Color(0xFF241C08);

  // The table's play surface (radial gradient center -> edge) - navy, echoing the crest background.
  static const tableCenter = Color(0xFF1C3660);
  static const tableEdge = Color(0xFF0B1730);

  // Gold rim (gradient) framing the table, echoing the crest's scrollwork border.
  static const rimLight = Color(0xFFD9B06B);
  static const rimDark = Color(0xFF8C6A33);

  // Card faces.
  static const cardFace = Color(0xFFFBF6EC);
  static const cardInkRed = Color(0xFFC85A4E);
  static const cardInkBlack = Color(0xFF13284D);
  static const cardBack = Color(0xFF13284D);
  static const cardBackPattern = Color(0xFFD9B06B);

  // Teams (jewel tones, richer than flat Material amber/blue).
  static const teamGold = Color(0xFFD9B06B);
  static const teamSapphire = Color(0xFF4FB8C4);

  // Text.
  static const textPrimary = Color(0xFFF3EAD8);
  static const textMuted = Color(0xFF9FB0C8);

  static const danger = Color(0xFFDC2626);
}

abstract final class AppTheme {
  /// Headings: Aref Ruqaa - a traditional Arabic calligraphic serif, giving
  /// titles the same elegant, ornate "royal crest" presence as the logo's
  /// gold serif wordmark (the Latin-only equivalent would be a Playfair
  /// Display-style serif, but this app's headings are Arabic).
  static TextStyle heading({double? fontSize, FontWeight? fontWeight, Color? color}) =>
      GoogleFonts.arefRuqaa(fontSize: fontSize, fontWeight: fontWeight, color: color);

  /// Body/UI text: Cairo - the standard, highly legible modern Arabic UI face.
  static TextTheme get _bodyTextTheme => GoogleFonts.cairoTextTheme();

  static ThemeData get theme {
    const scheme = ColorScheme.dark(
      primary: AppColors.gold,
      onPrimary: AppColors.onGold,
      secondary: AppColors.tableCenter,
      onSecondary: AppColors.textPrimary,
      surface: AppColors.surface,
      onSurface: AppColors.textPrimary,
      error: AppColors.danger,
      onError: Colors.white,
      outline: AppColors.rimLight,
    );

    final textTheme = _bodyTextTheme.apply(
      bodyColor: AppColors.textPrimary,
      displayColor: AppColors.textPrimary,
    ).copyWith(
      headlineSmall: heading(fontSize: 24, fontWeight: FontWeight.w600),
      titleLarge: heading(fontSize: 20, fontWeight: FontWeight.w600),
      titleMedium: heading(fontSize: 17, fontWeight: FontWeight.w600),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: AppColors.background,
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: AppColors.background,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
        titleTextStyle: heading(fontSize: 20, fontWeight: FontWeight.w600, color: AppColors.textPrimary),
      ),
      cardTheme: CardThemeData(
        color: AppColors.surface,
        elevation: 4,
        shadowColor: Colors.black54,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: AppColors.surfaceHigh,
        titleTextStyle: heading(fontSize: 20, fontWeight: FontWeight.w600, color: AppColors.gold),
        contentTextStyle: textTheme.bodyMedium,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.gold,
          foregroundColor: AppColors.onGold,
          textStyle: textTheme.labelLarge?.copyWith(fontWeight: FontWeight.bold),
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        ),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          backgroundColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.selected) ? AppColors.gold : AppColors.surfaceHigh,
          ),
          foregroundColor: WidgetStateProperty.resolveWith(
            (states) => states.contains(WidgetState.selected) ? AppColors.onGold : AppColors.textPrimary,
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.surfaceHigh,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
        labelStyle: const TextStyle(color: AppColors.textMuted),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: AppColors.surfaceHigh,
        labelStyle: textTheme.bodyMedium,
        side: BorderSide.none,
      ),
      iconTheme: const IconThemeData(color: AppColors.textPrimary),
      dividerColor: AppColors.rimLight,
    );
  }
}
