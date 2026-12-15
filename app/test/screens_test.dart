import 'dart:convert';

import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:prfc_app/main.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/rust/api/crypto.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/sync.dart';

import 'app_flow_test.dart' show ListReminders, MemoryPhoneStore;
import 'fake_server.dart';

const password = 'correct horse battery 2026';
final now = DateTime(2026, 12, 15, 10, 0);

void main() {
  late CreatedVault created;
  setUpAll(() async {
    await RustLib.init(externalLibrary: ExternalLibrary.open('../target/release/prfc_bridge.dll'));
    created = await Vault.create(password: password, mKib: 19456, t: 1, p: 1);
  });

  Future<(AppState, FakeServer)> unlocked(WidgetTester tester, {int? foodLimit}) async {
    final server = FakeServer();
    if (foodLimit != null) {
      final v = await Vault.unlock(header: created.header, password: password);
      final l = utf8.encode(jsonEncode({'type': 'limit', 'id': 'l1', 'version': 1, 'created': '2026-12-01T00:00:00Z', 'category': 'food', 'amount': foodLimit}));
      await Api('http://x', 'w', client: server.client()).push([StoredRecord('l1', 1, v.sealRecord(recordId: 'l1', version: BigInt.one, plaintext: l))]);
    }
    final s = AppState(
      store: MemoryPhoneStore(),
      reminders: ListReminders(),
      api: (l) => Api(l.base, l.token, client: server.client()),
      pair: (b, c, n) => completePairing(b, c, n, client: server.client()),
      clock: () => now,
    );
    await tester.runAsync(() async {
      await s.start();
      await s.pairWithQr(PairingCode.parse(jsonEncode({'prfc': 1, 'server': 'http://x', 'code': '123456', 'header': base64Encode(created.header)}))!);
    });
    await tester.pumpWidget(PrfcApp(state: s));
    expect(find.text('Open your board'), findsOneWidget);
    await tester.enterText(find.byType(TextField), password);
    await tester.runAsync(() async {
      await s.unlock(password);
      await s.syncNow();
    });
    await tester.pumpAndSettle();
    return (s, server);
  }

  testWidgets('a phone that is not linked asks for the QR code first', (tester) async {
    final s = AppState(store: MemoryPhoneStore(), reminders: ListReminders());
    await tester.runAsync(s.start);
    await tester.pumpWidget(PrfcApp(state: s));
    expect(find.text('Link this phone'), findsOneWidget);
    expect(find.text('Scan the code'), findsOneWidget);
    await tester.tap(find.text('No camera? Type the codes'));
    await tester.pump();
    expect(find.text('Recovery code from the paper'), findsOneWidget);
    final codeBox = tester.widget<TextField>(find.widgetWithText(TextField, 'Recovery code from the paper'));
    expect(codeBox.autocorrect, isFalse, reason: 'codes are not "corrected"');
  });

  testWidgets('today: add a task with the spell checker on; it shows under its area', (tester) async {
    await unlocked(tester);
    expect(find.text('Today'), findsOneWidget);
    expect(find.text('Nothing scheduled today.'), findsOneWidget);
    await tester.tap(find.text('Add'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Task'));
    await tester.tap(find.text('Professional').last);
    await tester.pump();
    final box = find.widgetWithText(TextField, 'What is it?');
    expect(tester.widget<TextField>(box).spellCheckConfiguration, isNotNull);
    await tester.enterText(box, 'Send the quarterly report');
    await tester.runAsync(() async {
      await tester.tap(find.text('Save'));
      await Future<void>.delayed(const Duration(milliseconds: 200));
    });
    await tester.pumpAndSettle();
    expect(find.text('Send the quarterly report'), findsOneWidget);
  });

  testWidgets('a spend over the food limit asks why before it is saved', (tester) async {
    final (s, _) = await unlocked(tester, foodLimit: 50000);
    expect(s.limits.length, 1);
    await tester.tap(find.text('Add'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Spend'));
    await tester.pump();
    await tester.enterText(find.widgetWithText(TextField, 'Amount (₹)'), '800');
    await tester.tap(find.text('Save'));
    await tester.pump();
    expect(find.text('Over the Food limit by ₹300.'), findsOneWidget);
    expect(s.entries, isEmpty);
    await tester.enterText(find.widgetWithText(TextField, 'Why is it worth it?'), 'Family dinner for Maa');
    await tester.runAsync(() async {
      await tester.tap(find.text('Save'));
      await Future<void>.delayed(const Duration(milliseconds: 200));
    });
    await tester.pumpAndSettle();
    final e = s.entries.single;
    expect((e.amount, e.category, e.overReason), (80000, 'food', 'Family dinner for Maa'));
    expect(find.text('₹800 · Food'), findsOneWidget);
  });

  testWidgets('lock goes back to the password and forgets what was on screen', (tester) async {
    final (s, _) = await unlocked(tester);
    await tester.tap(find.byTooltip('Lock'));
    await tester.pumpAndSettle();
    expect(find.text('Open your board'), findsOneWidget);
    expect(s.entries, isEmpty);
  });
}
