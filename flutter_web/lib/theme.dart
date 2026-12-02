import 'package:flutter/material.dart';

// One small palette. Colour carries meaning: blue is "your next step", green / amber / red are document and
// deadline states, everything else is ink and paper.
class Palette {
  static const ink = Color(0xFF172033);
  static const muted = Color(0xFF5B667A);
  static const paper = Color(0xFFF3F5F9);
  static const surface = Color(0xFFFFFFFF);
  static const line = Color(0xFFDCE1EA);
  static const cobalt = Color(0xFF2B4C9B);
  static const cobaltSoft = Color(0xFFE6ECFA);
  static const good = Color(0xFF1B7F57);
  static const goodSoft = Color(0xFFE3F4EC);
  static const warn = Color(0xFF9A5B0A);
  static const warnSoft = Color(0xFFFCEFD9);
  static const bad = Color(0xFFB3261E);
  static const badSoft = Color(0xFFFBE5E3);
}

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: Palette.cobalt).copyWith(
    primary: Palette.cobalt,
    onPrimary: Colors.white,
    surface: Palette.surface,
    onSurface: Palette.ink,
    error: Palette.bad,
    outline: Palette.line,
    secondaryContainer: Palette.cobaltSoft,
    onSecondaryContainer: Palette.cobalt,
  );
  final base = ThemeData(colorScheme: scheme, useMaterial3: true, scaffoldBackgroundColor: Palette.paper);
  final t = base.textTheme.apply(bodyColor: Palette.ink, displayColor: Palette.ink);
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(8));
  const label = TextStyle(fontWeight: FontWeight.w600, fontSize: 14);
  return base.copyWith(
    textTheme: t.copyWith(
      headlineMedium: t.headlineMedium?.copyWith(fontWeight: FontWeight.w700, letterSpacing: -0.8, height: 1.12),
      headlineSmall: t.headlineSmall?.copyWith(fontWeight: FontWeight.w700, letterSpacing: -0.4, height: 1.2),
      titleLarge: t.titleLarge?.copyWith(fontWeight: FontWeight.w700, letterSpacing: -0.3),
      titleMedium: t.titleMedium?.copyWith(fontWeight: FontWeight.w600, letterSpacing: -0.1),
      bodyLarge: t.bodyLarge?.copyWith(height: 1.5),
      bodyMedium: t.bodyMedium?.copyWith(height: 1.45),
      bodySmall: t.bodySmall?.copyWith(height: 1.4, color: Palette.muted),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(0, 44), shape: shape, textStyle: label)),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), shape: shape, textStyle: label, side: const BorderSide(color: Palette.line)),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: const Size(0, 40), shape: shape, textStyle: label)),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Palette.ink,
      contentTextStyle: const TextStyle(color: Colors.white, fontSize: 14),
      shape: shape,
    ),
    dividerTheme: const DividerThemeData(color: Palette.line, space: 1, thickness: 1),
  );
}
