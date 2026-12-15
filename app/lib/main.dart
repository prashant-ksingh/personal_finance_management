import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/db_store.dart';
import 'package:prfc_app/src/fingerprint.dart';
import 'package:prfc_app/src/reminders.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/ui/gate.dart';
import 'package:prfc_app/src/ui/home.dart';
import 'package:prfc_app/src/ui/theme.dart';

/// PRFC phone app: link by QR, unlock (fingerprint or password), Today, tasks board, money,
/// people, reviews and the rest of the board; quick add, reminders, sync.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await RustLib.init();
  final reminders = PhoneReminders();
  final state = AppState(store: await DbStore.open(), reminders: reminders, fingerprint: PhoneFingerprint());
  await state.start();
  runApp(PrfcApp(state: state));
  unawaited(reminders.init());
}

/// Locks when the app goes to the background and after 5 minutes without a touch.
const idleLock = Duration(minutes: 5);

class PrfcApp extends StatefulWidget {
  const PrfcApp({super.key, required this.state});
  final AppState state;
  @override
  State<PrfcApp> createState() => _PrfcAppState();
}

class _PrfcAppState extends State<PrfcApp> with WidgetsBindingObserver {
  Timer? _idle;
  final _nav = GlobalKey<NavigatorState>();
  bool _wasUnlocked = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _wasUnlocked = widget.state.unlocked;
    widget.state.addListener(_changed);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.state.removeListener(_changed);
    _idle?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused || s == AppLifecycleState.hidden) widget.state.lock();
  }

  void _changed() {
    final unlocked = widget.state.unlocked;
    // On lock, close every screen, sheet and dialog over the board: nothing stays on screen.
    if (_wasUnlocked && !unlocked) _nav.currentState?.popUntil((r) => r.isFirst);
    _wasUnlocked = unlocked;
    _touch();
  }

  void _touch() {
    _idle?.cancel();
    if (widget.state.unlocked) _idle = Timer(idleLock, widget.state.lock);
  }

  @override
  Widget build(BuildContext context) => Listener(
        onPointerDown: (_) => _touch(),
        child: ListenableBuilder(
          listenable: widget.state,
          builder: (context, _) {
            final s = widget.state;
            final theme = s.unlocked ? s.profile.theme : 'system';
            return MaterialApp(
              title: 'PRFC',
              navigatorKey: _nav,
              debugShowCheckedModeBanner: false,
              theme: prfcTheme(),
              darkTheme: prfcTheme(Brightness.dark),
              themeMode: switch (theme) { 'light' => ThemeMode.light, 'dark' => ThemeMode.dark, _ => ThemeMode.system },
              home: !s.ready
                  ? const Scaffold(body: Center(child: CircularProgressIndicator()))
                  : !s.paired
                      ? PairScreen(state: s)
                      : !s.unlocked
                          ? UnlockScreen(state: s)
                          : HomeShell(state: s),
            );
          },
        ),
      );
}
