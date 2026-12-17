import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/autolock.dart';
import 'package:prfc_app/src/db_store.dart';
import 'package:prfc_app/src/device_settings.dart';
import 'package:prfc_app/src/fingerprint.dart';
import 'package:prfc_app/src/phone_meter.dart';
import 'package:prfc_app/src/reminders.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/share_door.dart';
import 'package:prfc_app/src/ui/common.dart';
import 'package:prfc_app/src/ui/gate.dart';
import 'package:prfc_app/src/ui/home.dart';
import 'package:prfc_app/src/ui/theme.dart';

/// PRFC phone app: link by QR, unlock (fingerprint or password), Today, tasks board, money,
/// people, reviews and the rest of the board; quick add, reminders, sync.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await RustLib.init();
  final reminders = PhoneReminders();
  final state = AppState(store: await DbStore.open(), reminders: reminders, fingerprint: PhoneFingerprint(), settings: FileSettings(), door: PhoneShareDoor(), meter: AndroidMeter());
  await state.start();
  runApp(PrfcApp(state: state));
  unawaited(reminders.init());
}

/// The default lock time. The owner picks his own in Profile (autolock.dart, 2026-12-17).
const idleLock = Duration(minutes: defaultLockMinutes);

class PrfcApp extends StatefulWidget {
  const PrfcApp({super.key, required this.state});
  final AppState state;
  @override
  State<PrfcApp> createState() => _PrfcAppState();
}

class _PrfcAppState extends State<PrfcApp> with WidgetsBindingObserver {
  late final AutoLock _auto = AutoLock(lock: widget.state.lock, minutes: widget.state.lockMinutes);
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
    _auto.stop();
    super.dispose();
  }

  // Leaving the app no longer locks at once: the chosen time counts, like a screen lock.
  // With "0 minutes" it still locks on leaving; with "Never" it does not lock by itself.
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (!widget.state.unlocked) return;
    if (s == AppLifecycleState.paused || s == AppLifecycleState.hidden) _auto.away();
    if (s == AppLifecycleState.resumed) {
      _auto.back();
      unawaited(widget.state.readPhone());
    }
  }

  void _changed() {
    final unlocked = widget.state.unlocked;
    // On lock, close every screen, sheet and dialog over the board: nothing stays on screen.
    if (_wasUnlocked && !unlocked) _nav.currentState?.popUntil((r) => r.isFirst);
    final opened = unlocked && !_wasUnlocked;
    _wasUnlocked = unlocked;
    if (widget.state.lockMinutes != _auto.minutes) {
      _auto.minutes = widget.state.lockMinutes; // a new choice starts its full time now
    } else if (opened) {
      _touch();
    }
    if (!unlocked) _auto.stop();
  }

  /// Every touch gives a fresh full time.
  void _touch() {
    if (widget.state.unlocked) _auto.used();
  }

  @override
  Widget build(BuildContext context) => Listener(
        onPointerDown: (_) => _touch(),
        child: ListenableBuilder(
          listenable: widget.state,
          builder: (context, _) {
            final s = widget.state;
            final look = lookOf(s.unlocked ? s.profile.theme : 'system');
            return MaterialApp(
              title: 'PRFC',
              navigatorKey: _nav,
              debugShowCheckedModeBanner: false,
              theme: prfcTheme(look.day.tinted(s.accent, s.back)),
              darkTheme: prfcTheme(look.night.tinted(s.accent, s.back)),
              themeMode: look.mode,
              builder: (context, child) => TabletFrame(child: child!),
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
