import 'package:material_ui/material_ui.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';

/// PRFC phone app. Day 2: only the encryption bridge is wired in; the
/// screens (pairing, today's view, quick capture, alerts) come on Day 9.
Future<void> main() async {
  await RustLib.init();
  runApp(const PrfcApp());
}

class PrfcApp extends StatelessWidget {
  const PrfcApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      title: 'PRFC',
      home: Scaffold(body: Center(child: Text('PRFC'))),
    );
  }
}
