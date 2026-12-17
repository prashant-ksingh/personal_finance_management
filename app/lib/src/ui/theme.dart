import 'package:material_ui/material_ui.dart';

import '../colours.dart';

// The approved look (sample, 2026-12-15): soft grey page, white cards with round corners, one
// blue for actions; dark is AMOLED black so the screen uses less battery.

// Light tokens, kept for the pairing and unlock screens.
const pageBg = Color(0xFFEEF1F5);
const primary = Color(0xFF1F5FD6);
const ink = Color(0xFF16202E);
const soft = Color(0xFF5B6678);
const good = Color(0xFF1E7A46);
const danger = Color(0xFFB3261E);
const radius = 22.0;

/// Every colour a screen needs, for light or dark. Read with `Pal.of(context)`.
class Pal extends ThemeExtension<Pal> {
  const Pal({
    required this.bg,
    required this.surface,
    required this.soft,
    required this.text,
    required this.muted,
    required this.line,
    required this.blue,
    required this.blueSoft,
    required this.blueInk,
    required this.ink,
    required this.gold,
    required this.goldSoft,
    required this.red,
    required this.redSoft,
    required this.green,
    required this.greenSoft,
    required this.hero,
    required this.dark,
  });

  final Color bg, surface, soft, text, muted, line, blue, blueSoft, blueInk, ink, gold, goldSoft, red, redSoft, green, greenSoft;

  /// The two colours of the "Next up" card, dark enough for white words.
  final List<Color> hero;
  final bool dark;

  static const light = Pal(
    bg: Color(0xFFEEF1F5),
    surface: Colors.white,
    soft: Color(0xFFF5F7FA),
    text: Color(0xFF141B26),
    muted: Color(0xFF5B6675),
    line: Color(0xFFE3E8EE),
    blue: Color(0xFF1F5FD6),
    blueSoft: Color(0xFFE8F0FD),
    blueInk: Color(0xFF1747A6),
    ink: Color(0xFF10161F),
    gold: Color(0xFF8A6A1F),
    goldSoft: Color(0xFFF6EFDC),
    red: Color(0xFFB3261E),
    redSoft: Color(0xFFFBE9E7),
    green: Color(0xFF1E7A46),
    greenSoft: Color(0xFFE4F4EA),
    hero: [Color(0xFF1F5FD6), Color(0xFF1747A6)],
    dark: false,
  );

  static const black = Pal(
    bg: Colors.black,
    surface: Color(0xFF11161E),
    soft: Color(0xFF1B2330),
    text: Color(0xFFE8ECF2),
    muted: Color(0xFF9AA5B4),
    line: Color(0xFF263040),
    blue: Color(0xFF4C8DFF),
    blueSoft: Color(0xFF172640),
    blueInk: Color(0xFF9CC0FF),
    ink: Color(0xFF05080C),
    gold: Color(0xFFD4B25A),
    goldSoft: Color(0xFF2B2412),
    red: Color(0xFFF2B8B5),
    redSoft: Color(0xFF3A1715),
    green: Color(0xFF7FD3A0),
    greenSoft: Color(0xFF12291C),
    hero: [Color(0xFF14284A), Color(0xFF0E1B33)],
    dark: true,
  );

  /// Warm and light: what the phone setting shows by day. The values are the website's.
  static const peach = Pal(
    bg: Color(0xFFFBF2EA),
    surface: Colors.white,
    soft: Color(0xFFFFF7F1),
    text: Color(0xFF2A1E16),
    muted: Color(0xFF6B5B4F),
    line: Color(0xFFEFDCCD),
    blue: Color(0xFFB04A24),
    blueSoft: Color(0xFFFDE6D9),
    blueInk: Color(0xFF8F3A1B),
    ink: Color(0xFF24170F),
    gold: Color(0xFF7F5F16),
    goldSoft: Color(0xFFFBF1DC),
    red: Color(0xFFA8281F),
    redSoft: Color(0xFFFBE4E1),
    green: Color(0xFF2F6B40),
    greenSoft: Color(0xFFE2EFE4),
    hero: [Color(0xFFB04A24), Color(0xFF8F3A1B)],
    dark: false,
  );

  /// Warm and dark: what the phone setting shows at night.
  static const plum = Pal(
    bg: Color(0xFF170F1B),
    surface: Color(0xFF241828),
    soft: Color(0xFF2F2134),
    text: Color(0xFFF5ECF2),
    muted: Color(0xFFC4B0BF),
    line: Color(0xFF43304A),
    blue: Color(0xFFFFB08C),
    blueSoft: Color(0xFF43263A),
    blueInk: Color(0xFFFFC4A8),
    ink: Color(0xFF0E0811),
    gold: Color(0xFFE0BD68),
    goldSoft: Color(0xFF33281A),
    red: Color(0xFFFFB9B3),
    redSoft: Color(0xFF47201F),
    green: Color(0xFF9FDCB2),
    greenSoft: Color(0xFF1F3326),
    hero: [Color(0xFF5A2E4A), Color(0xFF3A1F38)],
    dark: true,
  );

  static Pal of(BuildContext context) => Theme.of(context).extension<Pal>() ?? light;

  /// This look with another accent and background (D18); 'look' keeps its own.
  Pal tinted(String accent, String back) {
    final t = dark ? tints[accent]?.$2 : tints[accent]?.$1;
    final b = dark ? backTints[back]?.$2 : backTints[back]?.$1;
    if (t == null && b == null) return this;
    return Pal(
      bg: b == null ? bg : Color(b.$1),
      surface: surface,
      soft: b == null ? soft : Color(b.$2),
      text: text,
      muted: muted,
      line: line,
      blue: t == null ? blue : Color(t.primary),
      blueSoft: t == null ? blueSoft : Color(t.soft),
      blueInk: t == null ? blueInk : Color(t.ink),
      ink: ink,
      gold: gold,
      goldSoft: goldSoft,
      red: red,
      redSoft: redSoft,
      green: green,
      greenSoft: greenSoft,
      hero: t == null ? hero : [Color(t.fill), dark ? Color(t.soft) : Color(t.ink)],
      dark: dark,
    );
  }

  /// Colour on a filled blue button.
  Color get onBlue => dark ? const Color(0xFF05080C) : Colors.white;

  @override
  Pal copyWith() => this;

  @override
  Pal lerp(Pal? other, double t) => t < 0.5 || other == null ? this : other;
}

/// The palettes to use by day and at night, and which of them to show, for a look in the profile.
/// Black where none was picked.
({Pal day, Pal night, ThemeMode mode}) lookOf(String theme) => (
      day: theme == 'light' ? Pal.light : Pal.peach,
      night: theme == 'dark' || theme == 'system' ? Pal.black : Pal.plum,
      mode: switch (theme) { 'peach' || 'light' => ThemeMode.light, 'device' => ThemeMode.system, _ => ThemeMode.dark },
    );

ThemeData prfcTheme([Pal p = Pal.peach]) {
  final brightness = p.dark ? Brightness.dark : Brightness.light;
  final scheme = ColorScheme.fromSeed(
    seedColor: p.blue,
    brightness: brightness,
    primary: p.blue,
    onPrimary: p.onBlue,
    surface: p.surface,
    onSurface: p.text,
    error: p.red,
  );
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    extensions: [p],
    scaffoldBackgroundColor: p.bg,
    dividerColor: p.line,
    textTheme: Typography.material2021().englishLike.apply(bodyColor: p.text, displayColor: p.text).copyWith(
          bodyMedium: TextStyle(fontSize: 15, color: p.text),
          bodyLarge: TextStyle(fontSize: 16, color: p.text),
        ),
    appBarTheme: AppBarTheme(backgroundColor: p.bg, foregroundColor: p.text, elevation: 0, scrolledUnderElevation: 0),
    cardTheme: CardThemeData(
      color: p.surface,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(radius)),
    ),
    drawerTheme: DrawerThemeData(backgroundColor: p.surface),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: p.surface, showDragHandle: true),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: const Size(48, 52), shape: const StadiumBorder(), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48), shape: const StadiumBorder(), side: BorderSide(color: p.line)),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: const Size(48, 48))),
    chipTheme: ChipThemeData(
      backgroundColor: p.soft,
      selectedColor: p.blueSoft,
      side: BorderSide.none,
      labelStyle: TextStyle(fontSize: 15, color: p.text, fontWeight: FontWeight.w600),
      shape: const StadiumBorder(),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: p.surface,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
    ),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, actionTextColor: p.dark ? p.blue : null, backgroundColor: p.dark ? p.soft : p.ink, contentTextStyle: TextStyle(color: p.dark ? p.text : Colors.white, fontSize: 15)),
  );
}

/// Every free-text box: the phone's own spell checker underlines mistakes and suggests fixes
/// (owner 2026-12-15: spelling matters most). The words never leave the phone for this.
const spellCheck = SpellCheckConfiguration();
