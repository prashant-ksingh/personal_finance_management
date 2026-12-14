// Runs on a phone or emulator: flutter test integration_test
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:prfc_app/main.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async => await RustLib.init());
  testWidgets('the app starts with the Rust bridge loaded', (tester) async {
    await tester.pumpWidget(const PrfcApp());
    expect(find.text('PRFC'), findsOneWidget);
  });
}
