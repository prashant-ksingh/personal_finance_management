import 'package:material_ui/material_ui.dart';

// The website's look (owner-approved sample, 2026-12-15): soft grey page, white cards with
// round corners, one blue for actions.
const pageBg = Color(0xFFEEF1F5);
const primary = Color(0xFF1F5FD6);
const ink = Color(0xFF16202E);
const soft = Color(0xFF5B6678);
const good = Color(0xFF1E7A46);
const danger = Color(0xFFB3261E);
const radius = 22.0;

ThemeData prfcTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: primary, primary: primary, surface: Colors.white);
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: pageBg,
    appBarTheme: const AppBarTheme(backgroundColor: pageBg, foregroundColor: ink, elevation: 0, scrolledUnderElevation: 0),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(radius)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: const Size(48, 52), shape: const StadiumBorder(), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: const Size(48, 52), shape: const StadiumBorder()),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
    ),
  );
}

/// Every free-text box: the phone's own spell checker underlines mistakes and suggests fixes
/// (owner 2026-12-15: spelling matters most). The words never leave the phone for this.
const spellCheck = SpellCheckConfiguration();
