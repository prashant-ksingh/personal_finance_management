// Runs on a phone or emulator: flutter test integration_test
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:prfc_app/main.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/db_store.dart';
import 'package:prfc_app/src/reminders.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async => await RustLib.init());
  testWidgets('the app starts with the Rust bridge loaded and asks to link the phone', (tester) async {
    final state = AppState(store: await DbStore.open(), reminders: PhoneReminders());
    await state.start();
    await tester.pumpWidget(PrfcApp(state: state));
    await tester.pump();
    expect(find.text('Link this phone'), findsOneWidget);
  });
}
