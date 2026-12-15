import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/db_store.dart';
import 'package:prfc_app/src/reminders.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/ui/gate.dart';
import 'package:prfc_app/src/ui/theme.dart';
import 'package:prfc_app/src/ui/today.dart';

/// PRFC phone app (plan Day 9): link by QR, unlock, today's view, quick capture, reminders, sync.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await RustLib.init();
  final reminders = PhoneReminders();
  final state = AppState(store: await DbStore.open(), reminders: reminders);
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

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.state.addListener(_touch);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.state.removeListener(_touch);
    _idle?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused || s == AppLifecycleState.hidden) widget.state.lock();
  }

  void _touch() {
    _idle?.cancel();
    if (widget.state.unlocked) _idle = Timer(idleLock, widget.state.lock);
  }

  @override
  Widget build(BuildContext context) => Listener(
        onPointerDown: (_) => _touch(),
        child: MaterialApp(
          title: 'PRFC',
          theme: prfcTheme(),
          home: ListenableBuilder(
            listenable: widget.state,
            builder: (context, _) {
              final s = widget.state;
              if (!s.ready) return const Scaffold(body: Center(child: CircularProgressIndicator()));
              if (!s.paired) return PairScreen(state: s);
              if (!s.unlocked) return UnlockScreen(state: s);
              return TodayScreen(state: s);
            },
          ),
        ),
      );
}
