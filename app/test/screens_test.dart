// The phone screens with the real encryption (Windows bridge) and a fake server, on a
// Realme X7 sized screen (360 x 800). Each screen is checked for overflow, 48 px tap targets
// and labels; with --dart-define=SHOTS=true each is also saved as a picture in
// D:/PRFC/local_only/phone (git-ignored) to look at:
//   flutter test test/screens_test.dart --update-goldens --dart-define=SHOTS=true

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:prfc_app/main.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/greetings.dart';
import 'package:prfc_app/src/inbox.dart';
import 'package:prfc_app/src/life.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/ui/people.dart';
import 'package:prfc_app/src/parts.dart';
import 'package:prfc_app/src/pending.dart';
import 'package:prfc_app/src/phone_health.dart';
import 'package:prfc_app/src/phone_meter.dart';
import 'package:prfc_app/src/rust/api/crypto.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/search_docs.dart';
import 'package:prfc_app/src/share_door.dart';
import 'package:prfc_app/src/sync.dart';
import 'package:prfc_app/src/tasks.dart';
import 'package:prfc_app/src/ui/add.dart' show AddSheet;
import 'package:prfc_app/src/ui/common.dart' show QuickButton;
import 'package:prfc_app/src/ui/home.dart' show AppTab, HomeShell;
import 'package:prfc_app/src/ui/life.dart' show MealSheet;
import 'package:prfc_app/src/ui/search.dart' show openDoc;
import 'package:prfc_app/src/ui/tasks_board.dart' show TaskCard;
import 'package:prfc_app/src/ui/theme.dart' show Pal;
import 'package:prfc_app/src/usage.dart';

import 'app_flow_test.dart' show FakeFingerprint, ListReminders, MemoryPhoneStore;
import 'fake_server.dart';

/// Android's Share menu and browser, pretended.
class FakeDoor implements ShareDoor {
  Shared? waiting;
  void Function()? _tell;
  final opened = <String>[];
  final sent = <String>[];
  bool works = true;
  void share(String text, [String subject = '']) {
    waiting = (text: text, subject: subject);
    _tell?.call();
  }

  @override
  void listen(void Function() waiting) => _tell = waiting;
  @override
  Future<Shared?> take() async {
    final s = waiting;
    waiting = null;
    return s;
  }

  @override
  Future<bool> send(String text) async {
    sent.add(text);
    return works;
  }

  @override
  Future<bool> open(String url) async {
    opened.add(url);
    return works;
  }
}

/// Android's usage list, pretended: each day Instagram for an hour and Maps for a quarter.
class FakeMeter implements PhoneMeter {
  bool allowed = false;
  int settingsOpened = 0, reads = 0;
  String healthHere = 'ready';
  Set<String> granted = {};
  bool sayYes = true;
  final asked = <String>[], readKinds = <String>[];
  @override
  Future<String> healthState() async => healthHere;
  @override
  Future<bool> installHealth() async => false;
  @override
  Future<bool> openHealthSettings() async => true;
  @override
  Future<Set<String>> healthGranted() async => granted;
  @override
  Future<Set<String>> askHealth(String kind) async {
    asked.add(kind);
    if (sayYes) granted = {...granted, kind};
    return granted;
  }

  @override
  Future<HealthRead> health(DateTime from, DateTime until, Set<String> kinds) async {
    readKinds.add(kinds.join(' '));
    return (
      steps: [if (kinds.contains('steps')) (day: '2026-12-15', count: 8123)],
      sleep: [if (kinds.contains('sleep')) (from: DateTime(2026, 12, 14, 23), until: DateTime(2026, 12, 15, 6))],
      heart: [if (kinds.contains('heart')) (day: '2026-12-15', average: 71, low: 52, high: 128)],
    );
  }

  Future<void>? wait;
  @override
  Future<bool> usageAllowed() async => allowed;
  @override
  Future<void> openUsageSettings() async => settingsOpened++;
  @override
  Future<UseRead> usage(DateTime from, DateTime until) async {
    reads++;
    await wait;
    final events = <UseEvent>[];
    for (var d = from; d.isBefore(until); d = DateTime(d.year, d.month, d.day + 1)) {
      final at = d.add(const Duration(hours: 8));
      events.addAll([
        (kind: UseKind.unlocked, app: '', at: at),
        (kind: UseKind.opened, app: 'insta', at: at),
        (kind: UseKind.opened, app: 'maps', at: at.add(const Duration(hours: 1))),
        (kind: UseKind.screenOff, app: '', at: at.add(const Duration(minutes: 75))),
      ]);
    }
    return (events: events, names: {'insta': 'Instagram', 'maps': 'Maps, trains and a rather long name for an app'}, skip: <String>{});
  }
}

const password = 'correct horse battery 2026';
final now = DateTime(2026, 12, 16, 10, 0);
const shots = bool.fromEnvironment('SHOTS');

Future<void> loadFonts() async {
  const dir = 'C:/dev/flutter/bin/cache/artifacts/material_fonts';
  final roboto = FontLoader('Roboto');
  for (final f in ['roboto-regular', 'roboto-medium', 'roboto-bold', 'roboto-black', 'roboto-light']) {
    final file = File('$dir/$f.ttf');
    if (file.existsSync()) roboto.addFont(Future.value(ByteData.sublistView(file.readAsBytesSync())));
  }
  await roboto.load();
  // Text with no font named falls back to the test font (boxes); on the phone it is Roboto.
  final fallback = FontLoader('FlutterTest');
  for (final f in ['roboto-regular', 'roboto-bold']) {
    fallback.addFont(Future.value(ByteData.sublistView(File('$dir/$f.ttf').readAsBytesSync())));
  }
  await fallback.load();
  final icons = FontLoader('MaterialIcons')..addFont(Future.value(ByteData.sublistView(File('$dir/materialicons-regular.otf').readAsBytesSync())));
  await icons.load();
}

void main() {
  late CreatedVault created;
  setUpAll(() async {
    await RustLib.init(externalLibrary: ExternalLibrary.open('../target/release/prfc_bridge.dll'));
    created = await Vault.create(password: password, mKib: 19456, t: 1, p: 1);
    if (shots) await loadFonts();
  });

  Future<void> phoneSize(WidgetTester tester, {double width = 360}) async {
    tester.view.physicalSize = Size(width * 3, 800 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    // The phone has a spell checker; the test machine says it has one too.
    tester.binding.platformDispatcher.nativeSpellCheckServiceDefinedTestValue = true;
    addTearDown(tester.binding.platformDispatcher.clearNativeSpellCheckServiceDefined);
  }

  /// Lets real async work (sealing, saving, sync) finish, then draws.
  Future<void> settle(WidgetTester tester, [int ms = 150]) async {
    await tester.runAsync(() => Future<void>.delayed(Duration(milliseconds: ms)));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
  }

  /// Down the page on top: a list builds only the rows near the screen.
  Future<void> down(WidgetTester tester, [double by = 400]) async {
    await tester.drag(find.byType(ListView).hitTestable().last, Offset(0, -by));
    await settle(tester);
  }

  Future<void> tapIt(WidgetTester tester, Finder f) async {
    await tester.ensureVisible(f);
    await tester.pump();
    await tester.tap(f);
    await settle(tester);
  }

  /// People has no place in the bar at the bottom; with it shown, the menu leads there.
  Future<void> openPeople(WidgetTester tester) async {
    HomeShell.show(AppTab.people);
    await settle(tester);
  }

  Future<void> check(WidgetTester tester, String name) async {
    expect(tester.takeException(), isNull, reason: '$name: no overflow or error');
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline), reason: '$name: tap targets');
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline), reason: '$name: every button has words');
    if (shots) await expectLater(find.byType(MaterialApp), matchesGoldenFile('file:///D:/PRFC/local_only/phone/$name.png'));
  }

  Future<AppState> board(WidgetTester tester, {bool seed = true, String theme = 'light', FingerprintKey? finger, DateTime? at, ShareDoor? door, PhoneMeter? meter}) async {
    final server = FakeServer();
    final s = AppState(
      store: MemoryPhoneStore(),
      reminders: ListReminders(),
      api: (l) => Api(l.base, l.token, client: server.client()),
      pair: (b, c, n) => completePairing(b, c, n, client: server.client()),
      clock: () => at ?? now,
      fingerprint: finger,
      door: door,
      meter: meter,
    );
    await tester.runAsync(() async {
      await s.start();
      await s.pairWithQr(PairingCode.parse(jsonEncode({'prfc': 1, 'server': 'http://x', 'code': '123456', 'header': base64Encode(created.header)}))!);
      await s.unlock(password);
      if (!seed) return;
      var n = 0;
      String id() => 'id-${++n}';
      final t0 = now.subtract(const Duration(days: 3));
      await s.save(s.profile.update(now, name: 'Prashant Singh', theme: theme));
      final ravi = Person.fresh(name: 'Ravi', relation: 'cousin', now: t0, id: 'p-ravi', keepInTouchDays: 7);
      await s.save(ravi);
      await s.save(ravi.update(t0, colour: 'orange', monthlyLimit: 200000));
      final sunil = Person.fresh(name: 'Sunil', relation: 'old friend', now: t0, id: 'p-sunil');
      await s.save(sunil);
      await s.save(sunil.update(t0, colour: 'red', monthlyLimit: 0));
      final anita = Person.fresh(name: 'Anita', relation: 'sister', now: t0, id: 'p-anita', keepInTouchDays: 14);
      await s.save(anita);
      await s.save(anita.update(t0, colour: 'blue'));
      await s.save(Contact.fresh(personId: 'p-anita', day: '2026-12-14', how: 'call', note: '', now: t0, id: id()));
      for (final (text, area, st, pr, due) in [
        ('Send the invoice to Mehta', 'professional', 'done', 'high', '2026-12-16'),
        ('Call the bank about the card', 'personal', 'todo', 'urgent', '2026-12-16'),
        ('Review the site plan', 'professional', 'progress', 'medium', '2026-12-16'),
        ('Buy medicine for Maa', 'personal', 'todo', 'low', '2026-12-16'),
        ('Renew the car insurance', 'personal', 'backlog', 'none', null),
        ('Draft the Q1 plan', 'professional', 'todo', 'high', '2026-12-18'),
      ]) {
        await s.save(newEntry(area: area, kind: 'task', text: text, now: t0, id: id(), status: st, priority: pr, due: due, label: area == 'personal' ? 'Bank' : null));
      }
      await s.save(newEntry(area: 'personal', kind: 'schedule', text: 'Dentist on MG Road', now: now, id: id(), time: '12:00'));
      await s.save(newEntry(area: 'professional', kind: 'schedule', text: 'Call with the architect', now: now, id: id(), time: '16:30'));
      await s.save(newBudget(4000000, t0, id()));
      await s.save(Limit.fresh('food', 600000, t0, id()));
      await s.save(newEntry(area: 'personal', kind: 'spend', text: 'chai', now: now, id: id(), amount: 4000, category: 'food'));
      await s.save(newEntry(area: 'personal', kind: 'spend', text: 'Uber to office', now: now, id: id(), amount: 32000, category: 'transport'));
      await s.save(newEntry(area: 'personal', kind: 'spend', text: 'rent help', now: t0, id: id(), day: '2026-12-11', amount: 150000, category: 'family', personId: 'p-ravi'));
      await s.save(newEntry(area: 'personal', kind: 'received', text: 'paid back', now: t0, id: id(), day: '2026-12-04', amount: 90000, personId: 'p-ravi'));
      await s.save(Decision.fresh(area: 'personal', title: 'No more loans to Sunil', reason: 'Never paid back.', coolingHours: 24, now: t0, id: id(), personId: 'p-sunil'));
      await s.save(Decision.fresh(area: 'professional', title: 'No new clients until March', reason: '', coolingHours: 48, now: now.subtract(const Duration(hours: 2)), id: id()));
      await s.save(newProject(name: 'Flat interiors', area: 'personal', start: '2026-12-01', due: '2026-12-31', now: t0, id: id()));
      await s.save(HealthLog.fresh(kind: 'walk', day: '2026-12-14', value: 7200, note: '', now: t0, id: id()));
      await s.save(HealthLog.fresh(kind: 'walk', day: '2026-12-15', value: 4100, note: '', now: t0, id: id()));
      await s.save(HealthLog.fresh(kind: 'workout', day: '2026-12-15', value: 40, note: '', now: t0, id: id()));
      await s.save(newHealthTarget('workouts', 4, t0, id()));
      await s.save(newHealthTarget('stepsPerDay', 8000, t0, id()));
      await s.syncNow();
    });
    await tester.pumpWidget(PrfcApp(state: s));
    await settle(tester);
    return s;
  }

  /// A long list is drawn as it is scrolled: goes to its top, then down until [f] is there.
  Future<void> scrollTo(WidgetTester tester, Finder f) async {
    final list = find.byType(ListView).last;
    await tester.drag(list, const Offset(0, 5000));
    await settle(tester);
    for (var i = 0; i < 30 && f.evaluate().isEmpty; i++) {
      await tester.drag(list, const Offset(0, -200));
      await settle(tester, 20);
    }
    await tester.ensureVisible(f.first);
    await settle(tester);
  }

  /// A sheet back to its top, so no row is cut in half when it is checked.
  Future<void> sheetTop(WidgetTester tester) async {
    tester.state<ScrollableState>(find.descendant(of: find.byType(SingleChildScrollView).last, matching: find.byType(Scrollable)).first).position.jumpTo(0);
    await settle(tester);
  }

  Future<void> openMenu(WidgetTester tester, String item) async {
    await tapIt(tester, find.byTooltip('Open the menu'));
    if (find.text(item).evaluate().isEmpty) {
      await tester.drag(find.descendant(of: find.byType(Drawer), matching: find.byType(ListView)), const Offset(0, -300));
      await settle(tester);
    }
    await tapIt(tester, find.text(item).last);
  }

  testWidgets('not linked: asks for the QR code first; codes are not "corrected"', (tester) async {
    await phoneSize(tester);
    final s = AppState(store: MemoryPhoneStore(), reminders: ListReminders());
    await tester.runAsync(s.start);
    await tester.pumpWidget(PrfcApp(state: s));
    await settle(tester);
    expect(find.text('Link this phone'), findsOneWidget);
    await tester.tap(find.text('No camera? Type the codes'));
    await tester.pump();
    final codeBox = tester.widget<TextField>(find.widgetWithText(TextField, 'Recovery code from the paper'));
    expect(codeBox.autocorrect, isFalse);
  });

  testWidgets('not linked, phone in dark mode: every word can be read', (tester) async {
    await phoneSize(tester);
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    final s = AppState(store: MemoryPhoneStore(), reminders: ListReminders());
    await tester.runAsync(s.start);
    await tester.pumpWidget(PrfcApp(state: s));
    await settle(tester);
    expect(tester.widget<Text>(find.text('Link this phone')).style?.color, Pal.black.text);
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await check(tester, '00-link-dark');
  });

  testWidgets('unlock: fingerprint offered first, the password still works', (tester) async {
    await phoneSize(tester);
    final finger = FakeFingerprint()..allow = false;
    final s = await board(tester, seed: false, finger: finger);
    await tester.runAsync(() => s.turnOnFingerprint(password));
    s.lock();
    await settle(tester);
    expect(find.text('Open your board'), findsOneWidget);
    expect(find.text('Use fingerprint'), findsOneWidget);
    await check(tester, '01-unlock');
    await tester.enterText(find.byType(TextField), password);
    await tester.tap(find.text('Open'));
    await settle(tester, 600);
    expect(s.unlocked, isTrue);
  });

  testWidgets('unlock: the eye shows and hides the password, and it hides again once sent', (tester) async {
    await phoneSize(tester);
    final s = await board(tester, seed: false);
    s.lock();
    await settle(tester);
    TextField box() => tester.widget<TextField>(find.byType(TextField));
    await tester.enterText(find.byType(TextField), 'not my password');
    box().controller!.selection = const TextSelection.collapsed(offset: 3);
    await tester.pump();
    expect(box().obscureText, isTrue);
    expect(find.byTooltip('Hide password'), findsNothing);

    await tester.tap(find.byTooltip('Show password'));
    await tester.pump();
    expect(box().obscureText, isFalse);
    expect(box().controller!.text, 'not my password');
    expect(box().controller!.selection.baseOffset, 3);
    // Showing never turns on suggestions, corrections or learning by the keyboard.
    expect([box().autocorrect, box().enableSuggestions, box().enableIMEPersonalizedLearning], [false, false, false]);
    final eye = tester.getSize(find.ancestor(of: find.byTooltip('Hide password'), matching: find.byType(IconButton)).first);
    expect(eye.width >= 48 && eye.height >= 48, isTrue, reason: '$eye');
    expect(tester.getRect(find.byType(TextField)).contains(tester.getCenter(find.byTooltip('Hide password'))), isTrue);
    await check(tester, '01-unlock-shown');

    await tester.tap(find.byTooltip('Hide password'));
    await tester.pump();
    expect(box().obscureText, isTrue);

    // Shown, then sent: hidden at once, while the board is still opening.
    await tester.tap(find.byTooltip('Show password'));
    await tester.pump();
    await tester.tap(find.text('Open'));
    await tester.pump();
    expect(find.text('Opening…'), findsOneWidget);
    expect(box().obscureText, isTrue);
    await settle(tester, 600);
    expect(find.text("That password doesn't open this board."), findsOneWidget);
    expect(box().obscureText, isTrue);

    // Opened with the password showing, then locked: hidden on the next screen.
    await tester.enterText(find.byType(TextField), password);
    await tester.tap(find.byTooltip('Show password'));
    await tester.pump();
    await tester.tap(find.text('Open'));
    await settle(tester, 600);
    expect(s.unlocked, isTrue);
    s.lock();
    await settle(tester);
    expect(box().obscureText, isTrue);
  });

  testWidgets('turning the fingerprint on: the password box has the eye, hidden every time', (tester) async {
    await phoneSize(tester);
    await board(tester, seed: false, finger: FakeFingerprint());
    await openMenu(tester, 'Profile and settings');
    for (var i = 0; i < 2; i++) {
      await tapIt(tester, find.byType(Switch).first);
      final box = find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
      expect(tester.widget<TextField>(box).obscureText, isTrue);
      await tester.enterText(box, 'secret words');
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(tester.widget<TextField>(box).obscureText, isFalse);
      await check(tester, '17-fingerprint-password');
      await tapIt(tester, find.text('Cancel'));
    }
  });

  testWidgets('today: next up, tasks ticked and moved with undo, money, schedule', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    final hello = greet(now, 'Prashant Singh');
    expect(find.text(hello.title), findsOneWidget);
    expect(find.text(hello.line), findsOneWidget);
    expect(find.text('Dentist on MG Road'), findsWidgets);
    expect(find.text('1 of 4 done'), findsOneWidget);
    await check(tester, '02-today');

    expect(find.bySemanticsLabel(RegExp('^Done: Buy medicine for Maa')), findsOneWidget);
    await tapIt(tester, find.descendant(of: find.ancestor(of: find.text('Buy medicine for Maa'), matching: find.byType(Row)).first, matching: find.byType(InkWell)).first);
    expect(find.text('2 of 4 done'), findsOneWidget);
    await tapIt(tester, find.text('Undo'));
    expect(find.text('1 of 4 done'), findsOneWidget);

    await tester.ensureVisible(find.text('Call the bank about the card'));
    await tester.pump();
    await tester.drag(find.text('Call the bank about the card'), const Offset(-300, 0));
    await settle(tester);
    expect(find.text('Moved to tomorrow'), findsOneWidget);
    expect(find.text('1 of 3 done'), findsOneWidget);
    final bank = s.latest.firstWhere((e) => e.text == 'Call the bank about the card');
    expect(bank.due, '2026-12-17');
    await tester.scrollUntilVisible(find.text('Schedule'), 300);
    await check(tester, '03-today-lower');
  });

  testWidgets('today greets a very long name without running off the screen', (tester) async {
    for (final width in [360.0, 411.0]) {
      await phoneSize(tester, width: width);
      final day = now.add(const Duration(days: 1)); // a day on which the name shows
      final s = await board(tester, seed: false, at: day);
      const long = 'Venkatanarasimharajuvaripetasubrahmanyam'; // 40 letters, the most a name may have
      await tester.runAsync(() => s.save(s.profile.update(day, name: long)));
      await settle(tester);
      final hello = greet(day, long);
      expect(hello.title, contains(long));
      final box = tester.getRect(find.text(hello.title));
      expect(box.left >= 0 && box.right <= width, isTrue, reason: '$box');
      await check(tester, '02-today-long-name-${width.round()}');
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('add: "250 chai" is a food spend; a person over their limit needs a reason', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await tapIt(tester, find.byTooltip('Add'));
    await tester.enterText(find.byType(TextField).first, '250 chai');
    await settle(tester);
    expect(tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '₹ Spend')).selected, isTrue);
    expect(tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '🍽 Food')).selected, isTrue);
    await check(tester, '04-add-spend');
    await tapIt(tester, find.text('Save'));
    expect(s.latest.where((e) => e.kind == 'spend' && e.amount == 25000 && e.category == 'food' && e.text == 'chai'), hasLength(1));

    await tapIt(tester, find.byTooltip('Add'));
    await tester.enterText(find.byType(TextField).first, '1000 Ravi rent');
    await settle(tester);
    expect(find.textContaining('Ravi · Careful'), findsOneWidget);
    await tapIt(tester, find.text('Save'));
    expect(find.textContaining('Over the limit for Ravi by ₹500'), findsOneWidget);
    await check(tester, '05-add-over-limit');
    await tester.enterText(find.widgetWithText(TextField, 'Why is it worth it?'), 'His rent is due; he pays back in January');
    await tapIt(tester, find.text('Save'));
    expect(s.latest.where((e) => e.personId == 'p-ravi' && e.amount == 100000).single.overReason, 'His rent is due; he pays back in January');
  });

  testWidgets('tasks board: columns, T-numbers, status and priority pickers, new task', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openMenu(tester, 'Tasks board');
    expect(find.text('Tasks board'), findsOneWidget);
    expect(find.textContaining('Todo  3'), findsOneWidget);
    final chosen = tester.getRect(find.textContaining('Todo  3'));
    expect(chosen.left >= 0 && chosen.right <= tester.view.physicalSize.width / tester.view.devicePixelRatio, isTrue, reason: 'the chosen tab is on the screen');
    await check(tester, '06-board');
    await tapIt(tester, find.bySemanticsLabel(RegExp(r'^Status of T-2')));
    await check(tester, '07-board-picker');
    await tapIt(tester, find.text('In progress').last);
    expect(find.text('Moved to In progress'), findsOneWidget);
    expect(taskStatus(s.latest.firstWhere((e) => e.text == 'Call the bank about the card')), 'progress');
    await tapIt(tester, find.textContaining('New task in'));
    await tester.enterText(find.widgetWithText(TextField, 'The task'), 'Pay the electricity bill');
    await tapIt(tester, find.text('Add task'));
    expect(s.latest.where((e) => e.text == 'Pay the electricity bill' && taskStatus(e) == 'todo'), hasLength(1));
  });

  testWidgets('People is hidden in the app; Projects is in the bar; nothing of People is lost', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    final kept = s.people.length;
    expect(kept, greaterThan(0));
    showPeople = false;
    addTearDown(() => showPeople = true);
    HomeShell.show(AppTab.today);
    await settle(tester);
    expect(find.text('People'), findsNothing);
    expect(find.text('Keep in touch'), findsNothing);
    await check(tester, '72-no-people-today');
    await tapIt(tester, find.text('Projects').last);
    expect(find.text('New project'), findsOneWidget);
    expect(find.byType(BackButton), findsNothing, reason: 'a tab, not a page on top');
    await check(tester, '73-projects-tab');
    await tester.tap(find.byTooltip('Open the menu'));
    await settle(tester);
    expect(find.text('Pending'), findsWidgets);
    expect(find.text('People', skipOffstage: false), findsNothing);
    Navigator.of(tester.element(find.byTooltip('Close the menu'))).pop();
    await settle(tester);
    await tester.tap(find.byTooltip('Add'));
    await settle(tester);
    await tapIt(tester, find.text('₹ Spend').last);
    expect(find.text('Amount (₹)'), findsWidgets);
    expect(find.text('Pick a person', skipOffstage: false), findsNothing);
    await check(tester, '74-add-no-person');
    expect([...s.people, ...s.contacts], isEmpty);
    showPeople = true;
    expect(s.people.length, kept);
  });

  testWidgets('people: colours, limits, the person page with money history', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openPeople(tester);
    expect(find.text('Anita'), findsOneWidget);
    await check(tester, '08-people');
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Harmful 1'));
    expect(find.text('Ravi'), findsNothing);
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'All 3'));
    await tapIt(tester, find.text('Ravi'));
    expect(find.text('₹1,500'), findsWidgets);
    await check(tester, '09-person');
    await tester.scrollUntilVisible(find.text('Gave ₹1,500'), 300);
    await check(tester, '10-person-history');
    await tester.scrollUntilVisible(find.widgetWithText(ChoiceChip, 'Good'), -300);
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Good'));
    expect(s.people.firstWhere((x) => x.id == 'p-ravi').colour, 'green');
  });

  testWidgets('money, reviews (4 steps), and the menu screens draw without problems', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await tapIt(tester, find.text('Finance').last);
    await check(tester, '11-money');
    await down(tester, 500);
    expect(find.text('Money left this month'), findsOneWidget);

    await tapIt(tester, find.text('Reviews').last);
    await tapIt(tester, find.text('Start the evening review'));
    expect(find.text('1 · Today in short'), findsOneWidget);
    await check(tester, '12-review-1');
    await tapIt(tester, find.text('Next: spends'));
    for (var i = 0; i < 2; i++) {
      await tapIt(tester, find.byWidgetPredicate((w) => w is QuickButton && w.label == 'Yes' && !w.on).first);
    }
    await check(tester, '13-review-2');
    await tapIt(tester, find.text('Next: decisions'));
    await check(tester, '14-review-3');
    await tapIt(tester, find.text('Next: tomorrow'));
    await tapIt(tester, find.text('Approve and finish'));
    expect(currentReview(s.reviews, 'evening', now)!.status, 'done');
    expect(find.text('Review complete.'), findsOneWidget);

    for (final (item, name) in [('Decisions', '15-decisions'), ('Health', '17-health'), ('Bylaws', '18-bylaws'), ('Reports', '19-reports')]) {
      await openMenu(tester, item);
      await check(tester, name);
      await tester.pageBack();
      await settle(tester);
    }
    await tapIt(tester, find.bySemanticsLabel('Your profile'));
    expect(find.text('Prashant Singh'), findsWidgets);
    await check(tester, '20-profile');
  });

  testWidgets('today: Personal, Both, Work filters tasks, schedule and the count; money stays; kept on the phone', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    Finder chip(String l) => find.widgetWithText(ChoiceChip, l);
    expect(find.text('1 of 4 done'), findsOneWidget);
    final left = find.textContaining('· spent ₹');
    await tester.scrollUntilVisible(left, 300, scrollable: find.byType(Scrollable).first);
    final words = tester.widget<Text>(left).data;
    await tester.scrollUntilVisible(chip('Work'), -300, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, chip('Work'));
    expect(find.text('1 of 2 done'), findsOneWidget);
    expect(find.text('Buy medicine for Maa'), findsNothing);
    expect(find.text('Dentist on MG Road'), findsNothing);
    expect(find.text('Call with the architect'), findsWidgets);
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await check(tester, '26-today-work');
    expect(await tester.runAsync(() => s.settings.read('today_area')), 'professional');
    await tester.scrollUntilVisible(left, 300, scrollable: find.byType(Scrollable).first);
    expect(tester.widget<Text>(left).data, words, reason: 'money counts everything');
    await tester.scrollUntilVisible(find.text('Add anything'), 300, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.text('Add anything'));
    expect(tester.widgetList<ChoiceChip>(find.descendant(of: find.byType(BottomSheet), matching: find.widgetWithText(ChoiceChip, 'Professional'))).every((c) => c.selected), isTrue);
  });

  testWidgets('pending: add money owed, record a part payment that also goes into Finance', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openMenu(tester, 'Pending');
    await tapIt(tester, find.byType(FloatingActionButton).last);
    await tester.enterText(find.widgetWithText(TextField, 'In short'), 'Rent help');
    await tester.enterText(find.widgetWithText(TextField, 'Amount (₹)'), '15000');
    await settle(tester);
    final ravi = find.widgetWithText(ChoiceChip, 'Ravi').last;
    await tester.ensureVisible(ravi);
    await tapIt(tester, ravi);
    await check(tester, '37-pending-form');
    final save = find.widgetWithText(FilledButton, 'Save').last;
    await tester.ensureVisible(save);
    await tapIt(tester, save);
    expect(s.pending.single.personId, 'p-ravi');
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Owed to me 1'));
    await check(tester, '38-pending');
    await tapIt(tester, find.text('Rent help'));
    await check(tester, '39-pending-detail');
    final pay = find.text('Record a payment');
    await tester.ensureVisible(pay);
    await tapIt(tester, pay);
    await tester.enterText(find.widgetWithText(TextField, 'Amount (₹)').last, '5000');
    await settle(tester);
    await tapIt(tester, find.text('Save payment'));
    expect(s.pending.reduce((a, b) => a.version > b.version ? a : b).left, 1000000);
    final got = s.latest.singleWhere((e) => e.text == 'Rent help');
    expect((got.kind, got.amount, got.personId), ('received', 500000, 'p-ravi'));
  });

  testWidgets('needs you first: late money on Finance, People and Pending; a late task on the board', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await s.save(Pending.fresh(area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: 'p-ravi', day: '2026-12-01', due: '2026-12-10', now: s.clock(), id: 'late-1'));
    await s.save(newEntry(area: 'personal', kind: 'task', text: 'Old paperwork', now: s.clock(), id: 'late-2', due: '2026-12-09'));
    await settle(tester);
    await tapIt(tester, find.text('Finance').last);
    expect(find.text('Ravi · Rent help · ₹15,000'), findsOneWidget);
    await check(tester, '40-on-top-finance');
    await tapIt(tester, find.text('Ravi · Rent help · ₹15,000'));
    expect(find.text('Record a payment'), findsOneWidget);
    Navigator.of(tester.element(find.text('Record a payment'))).pop();
    await settle(tester);
    await openPeople(tester);
    await check(tester, '41-on-top-people');
    await tapIt(tester, find.text('Ravi · Rent help · ₹15,000'));
    expect(find.byType(PersonPage), findsOneWidget);
    Navigator.of(tester.element(find.byType(PersonPage))).pop();
    await settle(tester);
    await openMenu(tester, 'Tasks board');
    expect(find.textContaining('Needs you first: '), findsOneWidget);
    await check(tester, '42-on-top-board');
    await tapIt(tester, find.text('Show them'));
    expect(find.text('was due 9 Dec, passed'), findsOneWidget);
    await check(tester, '43-on-top-board-open');
  });

  testWidgets('the brief opens the person: ask, open the money, a note, a decision about them', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await s.save(Pending.fresh(area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: 'p-ravi', day: '2026-12-01', due: '2026-12-10', now: s.clock(), id: 'late-1'));
    await settle(tester);
    final row = find.text('Ravi · Rent help · ₹15,000');
    await tester.ensureVisible(row);
    await check(tester, '44-brief');
    await tapIt(tester, row);
    expect(find.byType(PersonPage), findsOneWidget);
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async {
      if (c.method == 'Clipboard.setData') copied = (c.arguments as Map)['text'] as String;
      return null;
    });
    final ask = find.text('Ask for the money');
    await tester.ensureVisible(ask);
    await check(tester, '45-person-between');
    await tapIt(tester, ask);
    expect(copied, startsWith('Hi Ravi, a reminder about ₹15,000 (Rent help)'));
    final decide = find.text('New decision');
    await tester.ensureVisible(decide);
    await tapIt(tester, decide);
    await tester.enterText(find.byType(TextField).first, 'No more loans');
    await settle(tester);
    final save = find.byType(FilledButton).last;
    await tester.ensureVisible(save);
    await tapIt(tester, save);
    expect(s.decisions.singleWhere((d) => d.title == 'No more loans').personId, 'p-ravi');
  });

  testWidgets('a category opens its chart: what happened each day, a spend, and its limit', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await tapIt(tester, find.text('Finance').last);
    await down(tester, 450);
    expect(find.text('Others owe you'), findsOneWidget);
    await check(tester, '47-finance-numbers');
    await down(tester, 700);
    final family = find.text('Family').first;
    await tester.ensureVisible(family);
    await tapIt(tester, family);
    expect(find.text('Family, this month'), findsOneWidget);
    expect(find.text('11 Dec: ₹1,500'), findsOneWidget);
    expect(find.text('rent help'), findsWidgets);
    await check(tester, '46-category-chart');
    await tapIt(tester, find.text('‹ Previous'));
    expect(find.text('10 Dec: ₹0'), findsOneWidget);
    await tapIt(tester, find.text('Next ›'));
    await tapIt(tester, find.text('rent help').last);
    expect(find.text('Edit'), findsWidgets);
    Navigator.of(tester.element(find.text('Edit').last)).pop();
    await settle(tester);
    final limit = find.text('Set a limit').last;
    await tester.ensureVisible(limit);
    await tapIt(tester, limit);
    await tester.enterText(find.byType(TextField).last, '3000');
    await settle(tester);
    await tapIt(tester, find.byType(FilledButton).last);
    expect(currentLimits(s.limits)['family'], 300000);
  });

  testWidgets('notifications: each opens its record, and Later puts it off', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openMenu(tester, 'Notifications');
    await check(tester, '51-notifications');
    final n = s.waitingNow.length;
    expect(n, greaterThan(0));
    final first = s.waitingNow.first;
    await tapIt(tester, find.byTooltip('Later: ${first.title}').first);
    await tapIt(tester, find.text('Tomorrow').last);
    expect(s.waitingNow.length, n - 1);
    await down(tester);
    await check(tester, '52-notifications-put-off');
    await tapIt(tester, find.text('Show now'));
    expect(s.waitingNow.length, n);
  });

  testWidgets('a task opens with its notes and its history', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openMenu(tester, 'Tasks board');
    await tapIt(tester, find.text('Call the bank about the card').first);
    await tester.enterText(find.widgetWithText(TextField, 'Notes'), 'Ask for Meena');
    await tapIt(tester, find.text('Save changes'));
    expect(s.latest.where((e) => e.notes == 'Ask for Meena'), hasLength(1));
    await tapIt(tester, find.text('Call the bank about the card').first);
    await tester.drag(find.byType(SingleChildScrollView).last, const Offset(0, -500));
    await settle(tester);
    expect(find.textContaining('Notes changed'), findsOneWidget);
    await check(tester, '53-task-history');
  });

  testWidgets('Today: a sticky is pinned and taken down, a card is hidden and moved', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await tapIt(tester, find.text('Cards'));
    await check(tester, '54-cards');
    await tapIt(tester, find.text('Next up'));
    while (s.widgets.order.firstOrNull != 'stickies') {
      await tapIt(tester, find.byTooltip('Move Stickies up'));
    }
    expect((s.widgets.hidden.single, s.widgets.order.first), ('next', 'stickies'));
    tester.state<NavigatorState>(find.byType(Navigator).last).pop();
    await settle(tester);
    await tapIt(tester, find.text('＋ Sticky'));
    await tester.enterText(find.byType(TextField).last, 'Book the gas cylinder');
    await tapIt(tester, find.byTooltip('Green'));
    await tapIt(tester, find.text('Pin it'));
    expect(s.stickies.single.colour, 'green');
    await check(tester, '55-sticky');
    await tapIt(tester, find.byTooltip('Take down: Book the gas cylinder'));
    expect(s.stickies, isEmpty);
    await tapIt(tester, find.text('Undo'));
    expect(s.stickies, hasLength(1));
  });

  testWidgets("what's new, the setup list, the pages row, a saved view and an accent", (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await check(tester, '61-today-start');
    await tapIt(tester, find.text("What's new"));
    await check(tester, '62-tour');
    for (final _ in [1, 2, 3]) {
      await tapIt(tester, find.text('Next'));
    }
    await tapIt(tester, find.text('Done'));
    expect(s.tourSeen, isTrue);
    expect(find.text("What's new"), findsNothing);
    if (s.setup.any((x) => !x.done)) {
      await tapIt(tester, find.textContaining('Set up:'));
      await check(tester, '63-setup');
      await tapIt(tester, find.text('Hide this'));
      expect(find.textContaining('Set up:'), findsNothing);
    }
    await s.setColours(accent: 'violet', back: 'sky');
    await settle(tester);
    await check(tester, '64-violet-sky');
    await tester.scrollUntilVisible(find.text('Tasks'), 200, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.text('Tasks'));
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Work'));
    await tapIt(tester, find.text('Filter'));
    await tapIt(tester, find.text('Save what is shown as a view'));
    await tester.enterText(find.byType(TextField).last, 'Work to do');
    await tapIt(tester, find.text('Save'));
    expect((s.views.single.name, s.views.single.area, s.views.single.status), ('Work to do', 'professional', 'todo'));
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'All').first);
    await tapIt(tester, find.text('Filter'));
    await check(tester, '65-saved-views');
    await tapIt(tester, find.text('Work to do'));
    await check(tester, '66-view-picked');
  });

  testWidgets('private things: hidden everywhere, kept through a lock, shown again only with the password', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await tester.runAsync(() async {
      await s.save(newEntry(area: 'personal', kind: 'task', text: 'Own errand', now: now.subtract(const Duration(days: 9)), id: 'own'));
      await s.save(newEntry(area: 'professional', kind: 'task', text: 'Office errand', now: now, id: 'office'));
    });
    final people = s.people.length, whole = s.entries.length, number = s.taskNumbers['office'];
    expect(people, greaterThan(0));
    await tester.runAsync(s.hidePrivate);
    await settle(tester);
    expect([...s.people, ...s.healthLogs, ...s.reviews, ...s.latest.where((e) => e.area == 'personal')], isEmpty);
    expect(s.taskNumbers['office'], number, reason: 'the numbers of the tasks do not move');
    expect(find.textContaining('Private hidden'), findsOneWidget);
    await check(tester, '69-private-today');
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await openPeople(tester);
    expect(find.text('People: private'), findsOneWidget);
    expect(find.textContaining('Ravi'), findsNothing);
    await check(tester, '70-private-people');
    expect(() => s.save(newBudget(100, now, 'b')), throwsArgumentError, reason: 'it would take the place of the hidden one');

    // Still hidden after a lock.
    await tester.runAsync(() async {
      s.lock();
      await s.unlock(password);
    });
    await settle(tester);
    expect((s.privateHidden, s.people.length), (true, 0));

    await tapIt(tester, find.text('Show').first);
    await tester.enterText(find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField)), 'not the password');
    await tapIt(tester, find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(FilledButton, 'Show')));
    await tester.runAsync(() => Future<void>.delayed(const Duration(seconds: 3)));
    await settle(tester);
    expect(find.textContaining("doesn't open this board"), findsOneWidget);
    expect(s.privateHidden, isTrue);
    await tester.enterText(find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField)), password);
    // Enter on the keyboard sends it, like the button.
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.runAsync(() => Future<void>.delayed(const Duration(seconds: 3)));
    await settle(tester);
    expect((s.privateHidden, s.people.length, s.entries.length), (false, people, whole));
  });

  testWidgets('income: a salary with a comment and nobody named, then opened', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await tapIt(tester, find.text('Finance').last);
    await tester.scrollUntilVisible(find.text('＋ Income'), 200, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.text('＋ Income'));
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Salary'));
    await tester.enterText(find.widgetWithText(TextField, 'Amount (₹)'), '50,000');
    await tester.enterText(find.widgetWithText(TextField, 'Comment (optional)'), 'With the bonus');
    await tester.drag(find.widgetWithText(TextField, 'Amount (₹)'), const Offset(0, 600));
    await settle(tester);
    await check(tester, '67-income');
    await tapIt(tester, find.widgetWithText(FilledButton, 'Save'));
    final e = s.latest.firstWhere((x) => x.text == 'Salary');
    expect((e.kind, e.amount, e.personId, e.notes), ('received', 5000000, null, 'With the bonus'));
    await tester.scrollUntilVisible(find.textContaining('With the bonus'), 300, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.textContaining('With the bonus'));
    expect(find.text('Comment'), findsOneWidget);
    await check(tester, '68-income-open');
    // A quick double tap keeps one change, not two.
    await tapIt(tester, find.text('Edit'));
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Save'));
    await settle(tester);
    final save = tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Save')).onPressed!;
    final kept = s.entries.where((x) => x.id == e.id).length;
    await tester.runAsync(() async {
      save();
      save();
      await Future<void>.delayed(const Duration(milliseconds: 300));
    });
    await settle(tester);
    expect(s.entries.where((x) => x.id == e.id).length, kept + 1);
  });

  testWidgets('finance by period: a day, a month before, and the tracker on Today', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await s.setWidgets((order: ['flow'], hidden: ['next', 'needs', 'numbers']));
    await settle(tester);
    expect(find.text('Income and expense'), findsOneWidget);
    await check(tester, '57-flow-today');
    await tapIt(tester, find.text('Finance').first);
    await tapIt(tester, find.text('Year'));
    await check(tester, '58-finance-year');
    await tapIt(tester, find.text('Day'));
    await tapIt(tester, find.byTooltip('The day before'));
    await check(tester, '59-finance-day');
    await tapIt(tester, find.text('Every day'));
    await check(tester, '60-every-day');
  });

  testWidgets('focus: a clock for one task, with a reminder when it ends', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await s.setWidgets((order: ['focus'], hidden: ['next', 'needs', 'numbers']));
    await settle(tester);
    await tapIt(tester, find.text('10 min'));
    await tapIt(tester, find.text('Start'));
    expect(s.focus!.minutes, 10);
    expect((s.reminders as ListReminders).scheduled.where((a) => a.title == 'Time is up'), hasLength(1));
    await down(tester, -600);
    await check(tester, '56-focus');
    await tapIt(tester, find.text('Stop'));
    expect(s.focus, isNull);
    expect((s.reminders as ListReminders).scheduled.where((a) => a.title == 'Time is up'), isEmpty);
  });

  testWidgets('labels: several on one task, a new one, and the board filtered by it', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openMenu(tester, 'Tasks board');
    final chip = find.text('Labels').first;
    await tapIt(tester, chip);
    final id = s.latest.where((e) => e.kind == 'task').map((e) => (e.id, e.version)).toSet();
    await tapIt(tester, find.byType(CheckboxListTile).at(1));
    await tester.enterText(find.byType(TextField).last, 'Garden');
    await settle(tester);
    await check(tester, '48-labels');
    await tapIt(tester, find.byType(FilledButton).last);
    final changed = s.latest.singleWhere((e) => e.kind == 'task' && !id.contains((e.id, e.version)));
    expect(changed.allLabels, containsAll(['Health', 'Garden']));
    await tapIt(tester, find.text('Filter'));
    final garden = find.text('Garden').last;
    await tapIt(tester, garden);
    expect(find.byType(TaskCard), findsOneWidget);
    await check(tester, '49-tasks-filtered');
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Garden'));
    await tapIt(tester, find.text('Manage labels'));
    await tester.enterText(find.byType(TextField).at(1), 'Wellness');
    await settle(tester);
    await check(tester, '50-label-list');
    await tapIt(tester, find.byType(FilledButton).last);
    expect(s.labels.names, contains('Wellness'));
    expect(s.latest.singleWhere((e) => e.id == changed.id).allLabels, containsAll(['Wellness', 'Garden']));
  });

  testWidgets('projects: status tabs, Blocked asks why, and a project opens its own work', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openMenu(tester, 'Projects');
    final x = s.projects.where((x) => x.status == 'active').first;
    Project now() => s.projects.singleWhere((y) => y.id == x.id);
    expect(find.text('Open projects'), findsOneWidget);
    await down(tester);
    final status = find.text('Status: In progress').first;
    await tester.ensureVisible(status);
    await tapIt(tester, status);
    await tapIt(tester, find.text('Blocked').last);
    await tester.enterText(find.widgetWithText(TextField, 'The reason'), 'Waiting for the permit');
    await tapIt(tester, find.text('Save as blocked'));
    expect(s.projects.where((y) => y.status == 'blocked').single.blockedReason, 'Waiting for the permit');
    await tester.scrollUntilVisible(find.widgetWithText(ChoiceChip, 'Blocked 1'), -300, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Blocked 1'));
    expect(find.text('Blocked: Waiting for the permit'), findsOneWidget);
    await check(tester, '33-projects-blocked');
    final id = s.projects.singleWhere((y) => y.status == 'blocked').id;
    await tapIt(tester, find.text('Work items ›'));
    expect(find.text('Nothing here yet.'), findsOneWidget);
    await tapIt(tester, find.byType(FloatingActionButton).last);
    await tester.enterText(find.widgetWithText(TextField, 'The task'), 'Ask at the office');
    await tapIt(tester, find.text('Add task'));
    expect(s.latest.singleWhere((e) => e.text == 'Ask at the office').projectId, id);
    expect(find.text('Ask at the office'), findsOneWidget);
    await check(tester, '34-project-work');
    expect(now().name, x.name);
  });

  testWidgets('people: the record is edited; a rating says what it sets, and is saved only by Save', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    Person sunil() => s.people.singleWhere((x) => x.id == 'p-sunil');
    await openPeople(tester);
    await tester.scrollUntilVisible(find.text('Sunil'), 250, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.text('Sunil'));
    await tapIt(tester, find.text('Edit').first);
    await tester.enterText(find.widgetWithText(TextField, 'How you know them'), 'Old flatmate');
    await check(tester, '31-person-about');
    await tapIt(tester, find.widgetWithText(FilledButton, 'Save'));
    expect(sunil().known, 'Old flatmate');
    final was = sunil().rating;
    await tester.scrollUntilVisible(find.byKey(const ValueKey('rate-9')), 250, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.byKey(const ValueKey('rate-9')));
    expect(find.textContaining('9 · Bad for me: see only when I must'), findsOneWidget);
    expect(tester.getSize(find.byKey(const ValueKey('rate-9'))).shortestSide, greaterThanOrEqualTo(44));
    expect(sunil().rating, was, reason: 'nothing is saved before Save');
    await check(tester, '32-person-rating');
    await tester.enterText(find.widgetWithText(TextField, 'Why? (optional)'), 'Never returned it');
    await settle(tester);
    await tapIt(tester, find.widgetWithText(FilledButton, 'Save rating'));
    expect((sunil().rating, sunil().ratingWhy, sunil().known), (9, 'Never returned it', 'Old flatmate'));
    expect(find.textContaining('Never returned it'), findsOneWidget);
  });

  testWidgets('decisions: tabs, mark for review, put in place from a day', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    final d = s.decisions.singleWhere((x) => x.title == 'No more loans to Sunil');
    expect(d.sectionAt(s.clock()), 'locked', reason: 'the sample board has one locked decision');
    await openMenu(tester, 'Decisions');
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Locked 1'));
    expect(find.text('No more loans to Sunil'), findsOneWidget);
    expect(find.text('No new clients until March'), findsNothing);
    await tapIt(tester, find.text('Mark for review'));
    expect(find.text('No locked decisions.'), findsOneWidget);
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'For review 1'));
    await tapIt(tester, find.text('Put in place'));
    await check(tester, '29-decision-place');
    await tapIt(tester, find.text('Send to the bylaws'));
    await tapIt(tester, find.widgetWithText(FilledButton, 'Save'));
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'In place 1'));
    expect(find.textContaining('Sent to the bylaws'), findsOneWidget);
    await check(tester, '30-decision-tabs');
    final n = s.decisions.singleWhere((x) => x.id == d.id);
    expect((n.placed, n.review, n.effective), ('bylaw', false, localDay(s.clock())));
  });

  testWidgets('finance: a row opens its details; the reason and how it was paid are written and kept', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await tapIt(tester, find.text('Finance').last);
    await tester.scrollUntilVisible(find.textContaining('rent help'), 300, scrollable: find.byType(Scrollable).first);
    await tapIt(tester, find.textContaining('rent help'));
    final sheet = find.byType(BottomSheet);
    expect(find.descendant(of: sheet, matching: find.text('Not written')), findsNWidgets(3));
    expect(find.descendant(of: sheet, matching: find.text('Ravi')), findsOneWidget);
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await check(tester, '27-finance-detail');
    await tapIt(tester, find.text('Edit'));
    await check(tester, '28-finance-edit');
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'UPI'));
    await tester.ensureVisible(find.widgetWithText(TextField, 'Reason: why was it paid?'));
    await tester.enterText(find.widgetWithText(TextField, 'Reason: why was it paid?'), 'His rent was late');
    await tapIt(tester, find.widgetWithText(FilledButton, 'Save'));
    expect(find.descendant(of: sheet, matching: find.text('His rent was late')), findsOneWidget);
    final e = s.latest.singleWhere((x) => x.text == 'rent help');
    expect((e.version, e.method, e.why, e.amount, e.personId), (2, 'upi', 'His rent was late', 150000, 'p-ravi'));
  });

  testWidgets('looks: the phone setting is Light on a light phone and Black on a dark one; each look shows and Undo goes back', (tester) async {
    await phoneSize(tester);
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.light;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    final s = await board(tester, theme: 'system');
    Pal shown() => Pal.of(tester.element(find.byType(Scaffold).first));
    expect(shown(), same(Pal.light));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await check(tester, '71-today-light');
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    await settle(tester, 300);
    expect(shown(), same(Pal.black));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await check(tester, '72-today-black');

    await tapIt(tester, find.bySemanticsLabel('Your profile'));
    for (final (name, pal) in [('Peach', Pal.peach), ('Light', Pal.light), ('Plum', Pal.plum), ('Black', Pal.black)]) {
      await tester.scrollUntilVisible(find.text(name), 200, scrollable: find.byType(Scrollable).last);
      await tapIt(tester, find.text(name));
      await settle(tester, 300);
      expect(shown(), same(pal), reason: name);
      await expectLater(tester, meetsGuideline(textContrastGuideline), reason: name);
      await check(tester, '25-profile-${name.toLowerCase()}');
    }
    expect(s.profile.theme, 'dark');
    await tapIt(tester, find.text('Undo').last);
    await settle(tester, 300);
    expect(s.profile.theme, 'plum');
    expect(shown(), same(Pal.plum));
  });

  testWidgets('evening review: what is added for tomorrow is for tomorrow, and shows in the plan', (tester) async {
    await phoneSize(tester);
    final s = await board(tester, seed: false);
    final tomorrow = nextDay(localDay(now));
    await tapIt(tester, find.text('Reviews').last);
    await tapIt(tester, find.text('Start the evening review'));
    for (final next in ['Next: spends', 'Next: decisions', 'Next: tomorrow']) {
      await tapIt(tester, find.text(next));
    }
    final sheet = find.byType(AddSheet);
    Future<void> write(String text) async {
      await tapIt(tester, find.text('＋ Add for tomorrow'));
      await tester.enterText(find.descendant(of: sheet, matching: find.byType(TextField)).first, text);
      await settle(tester);
    }

    await write('Pay the electrician');
    await check(tester, '14-review-4-add');
    await tapIt(tester, find.text('Save'));
    expect(s.latest.singleWhere((e) => e.text == 'Pay the electrician'), isA<Entry>().having((e) => e.kind, 'kind', 'task').having((e) => e.due, 'due', tomorrow));
    expect(find.text('Pay the electrician'), findsOneWidget, reason: 'in the plan for tomorrow');

    await write('6pm gym');
    await tapIt(tester, find.text('Save'));
    expect(s.latest.singleWhere((e) => e.text == '6pm gym'), isA<Entry>().having((e) => e.kind, 'kind', 'schedule').having((e) => e.day, 'day', tomorrow));

    // Today, when he says so, stays today while he goes on typing.
    await write('8pm call');
    await tapIt(tester, find.descendant(of: sheet, matching: find.widgetWithText(ChoiceChip, 'Today')));
    await tester.enterText(find.descendant(of: sheet, matching: find.byType(TextField)).first, '8pm call Maa');
    await settle(tester);
    await tapIt(tester, find.text('Save'));
    expect(s.latest.singleWhere((e) => e.text == '8pm call Maa').day, localDay(now));
  });

  testWidgets('drawer, dark (black) theme and the wider 411 px screen', (tester) async {
    await phoneSize(tester, width: 411);
    await board(tester, theme: 'dark');
    await check(tester, '21-today-dark-411');
    await tapIt(tester, find.byTooltip('Open the menu'));
    await check(tester, '22-menu-dark');
  });

  testWidgets('lock closes every open screen and forgets the board', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    await openMenu(tester, 'Projects');
    expect(find.text('Open projects'), findsOneWidget);
    s.lock();
    await settle(tester);
    expect(find.text('Open your board'), findsOneWidget);
    expect(find.text('Open projects'), findsNothing);
    expect(find.text('Flat interiors'), findsNothing);
    expect(s.entries, isEmpty);
    expect(s.others, isEmpty);
  });

  Finder searchBox() => find.descendant(of: find.byType(AppBar), matching: find.byType(TextField));
  Finder inResults(String text) => find.textContaining(text, findRichText: true);

  testWidgets('search everything: spelling put right, amount, the detail, and open where it lives', (tester) async {
    await phoneSize(tester);
    await board(tester);
    await tapIt(tester, find.byTooltip('Search everything'));
    final box = tester.widget<TextField>(searchBox());
    expect((box.autofocus, box.autocorrect, box.enableSuggestions, box.enableIMEPersonalizedLearning), (true, false, false, false));
    expect(find.byType(Card), findsNothing, reason: 'an empty box shows nothing');
    await check(tester, '31-search-empty');

    await tester.enterText(searchBox(), 'invoce');
    await settle(tester);
    expect(inResults('Showing results for invoice'), findsOneWidget);
    expect(inResults('Send the invoice to Mehta'), findsOneWidget);
    await check(tester, '32-search-fixed');
    await tapIt(tester, find.text('Search for “invoce” instead'));
    expect(inResults('Nothing found for “invoce”'), findsOneWidget);

    // A name finds the person, the money and the decision, each in its group.
    await tester.enterText(searchBox(), 'sunil');
    await settle(tester);
    expect(find.text('People'), findsWidgets);
    expect(inResults('No more loans to Sunil'), findsOneWidget);
    await check(tester, '33-search-groups');

    await tester.enterText(searchBox(), '1,500');
    await settle(tester);
    await tapIt(tester, inResults('rent help'));
    expect(inResults('Family'), findsOneWidget);
    await check(tester, '34-search-detail');
    await tapIt(tester, find.text('Open Finance'));
    expect(find.text('Income and expense'), findsOneWidget);
    expect(searchBox(), findsNothing);
  });

  testWidgets('search from a list: that list first, then everywhere; a person opens on their own page', (tester) async {
    await phoneSize(tester, width: 411);
    final s = await board(tester, theme: 'dark');
    await openMenu(tester, 'Tasks board');
    await tapIt(tester, find.text('Search Tasks'));
    await tester.enterText(searchBox(), 'anita');
    await settle(tester);
    expect(inResults('Nothing found for “anita” in Tasks.'), findsOneWidget);
    await check(tester, '35-search-tab-none-dark-411');
    await tapIt(tester, find.text('Search everywhere'));
    await check(tester, '36-search-everywhere-dark-411');
    // The person comes before the calls with them.
    await tapIt(tester, inResults('Anita').first);
    await tapIt(tester, find.text('Open People'));
    expect(find.text('Search People'), findsNothing, reason: 'on the person page, not the list');
    expect(find.text('Anita'), findsWidgets);

    // A record written while the search is open is found at once.
    await tester.pageBack();
    await settle(tester);
    await tapIt(tester, find.text('Search People'));
    await tester.enterText(searchBox(), 'zubeda');
    await settle(tester);
    expect(inResults('Nothing found'), findsOneWidget);
    await tester.runAsync(() => s.save(Person.fresh(name: 'Zubeda', relation: 'aunt', now: now, id: 'p-z')));
    await settle(tester);
    expect(inResults('Nothing found'), findsNothing);
    expect(inResults('aunt'), findsNothing, reason: 'the title already says why');

    // Locking closes the search and forgets it.
    s.lock();
    await settle(tester);
    expect(find.text('Open your board'), findsOneWidget);
    expect(inResults('Zubeda'), findsNothing);
  });

  testWidgets('search: several words equally near are offered, and a tap answers', (tester) async {
    await phoneSize(tester);
    final s = await board(tester, seed: false);
    await tester.runAsync(() async {
      await s.save(newEntry(area: 'both', kind: 'note', text: 'Walk by the river', now: now, id: 'n1'));
      await s.save(newEntry(area: 'both', kind: 'note', text: 'Talk to the society office', now: now, id: 'n2'));
    });
    await settle(tester);
    await tapIt(tester, find.byTooltip('Search everything'));
    await tester.enterText(searchBox(), 'qalk');
    await settle(tester);
    expect(inResults('Did you mean:'), findsOneWidget);
    await check(tester, '37-search-did-you-mean');
    await tapIt(tester, find.text('walk'));
    expect(tester.widget<TextField>(searchBox()).controller!.text, 'walk');
    expect(inResults('Walk by the river'), findsOneWidget);
    expect(inResults('Talk to the society'), findsNothing);
  });

  testWidgets('health: water, mood, habits, food, groceries and the planner', (tester) async {
    await phoneSize(tester);
    final s = await board(tester);
    String health() => s.healthLogs.where((l) => l.kind == 'water').map((l) => l.value).join(' ');
    await openMenu(tester, 'Health');
    // Generic at first; then the owner's own bottle.
    await scrollTo(tester, find.text('+250 ml'));
    expect(find.textContaining('of 2 L', findRichText: true), findsOneWidget);
    await tapIt(tester, find.text('+250 ml'));
    await tapIt(tester, find.text('+500 ml'));
    await tapIt(tester, find.text('Undo 500 ml'));
    expect(health(), '250');
    await tapIt(tester, find.text('Customise').first);
    await tester.enterText(find.widgetWithText(TextField, 'Name, like Green tin bottle'), 'Green tin bottle');
    await tester.enterText(find.widgetWithText(TextField, 'Holds (ml)'), 'abc');
    await tapIt(tester, find.text('Add it'));
    expect(find.text('How much is it? Enter a number.'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Holds (ml)'), '750');
    await tapIt(tester, find.text('🟢'));
    await tapIt(tester, find.text('Add it'));
    await sheetTop(tester);
    await check(tester, '40-life-portions');
    await tester.tapAt(const Offset(180, 30)); // outside the sheet
    await settle(tester);
    await tapIt(tester, find.text('🟢 Green tin bottle · 750 ml'));
    expect(find.textContaining('1 L ', findRichText: true), findsOneWidget);
    await scrollTo(tester, find.bySemanticsLabel('Good'));
    await tapIt(tester, find.bySemanticsLabel('Good'));
    await tester.enterText(find.widgetWithText(TextField, 'A word about it (optional)'), 'Calm');
    await tapIt(tester, find.text('Save'));
    expect(find.text('Last today: Good, Calm'), findsOneWidget);
    await check(tester, '41-life-health');

    await scrollTo(tester, find.text('✓ Habits'));
    await tapIt(tester, find.text('✓ Habits'));
    for (final idea in ['Make the bed', 'Early to bed', 'No sugar']) {
      await tapIt(tester, find.text('New habit'));
      await tapIt(tester, find.text(idea).last);
      if (idea == 'Early to bed') {
        await sheetTop(tester);
        await check(tester, '42-life-new-habit');
      }
      await tapIt(tester, find.text('Add habit'));
    }
    await tapIt(tester, find.byWidgetPredicate((w) => w is Checkbox && w.semanticLabel == 'Make the bed'));
    expect(find.text('1 day in a row · best 1 day'), findsOneWidget);
    await tapIt(tester, find.byWidgetPredicate((w) => w is Checkbox && w.semanticLabel == 'Make the bed'));
    expect(find.text('Not started'), findsOneWidget, reason: 'a tick can be taken back');
    await tapIt(tester, find.text('I slipped'));
    await tapIt(tester, find.text('Undo the slip'));
    await check(tester, '43-life-habits');
    await tester.pageBack();
    await settle(tester);

    await tapIt(tester, find.text('🍽 Food'));
    await tapIt(tester, find.text('Add food'));
    await tapIt(tester, find.text('Common foods (rough guides)'));
    await tapIt(tester, find.text('Egg · 1 piece'));
    final sheet = find.byType(MealSheet);
    Finder box(String label) => find.descendant(of: sheet, matching: find.widgetWithText(TextField, label));
    await tester.enterText(box('How much (optional)'), '3');
    await settle(tester);
    expect(tester.widget<TextField>(box('Protein, g')).controller!.text, '18');
    await tester.enterText(box('Cost, ₹ (optional)'), '90');
    await settle(tester);
    final before = s.latest.length;
    await tapIt(tester, find.descendant(of: sheet, matching: find.text('Add food')));
    expect(find.text('Was the spend needed? Pick one.'), findsOneWidget);
    expect(s.latest, hasLength(before), reason: 'nothing half-saved');
    await tapIt(tester, find.descendant(of: sheet, matching: find.text('Needed')));
    await sheetTop(tester);
    await check(tester, '44-life-add-food');
    await tapIt(tester, find.descendant(of: sheet, matching: find.text('Add food')));
    final meal = s.meals.single;
    final spend = s.latest.singleWhere((e) => e.id == meal.spendId);
    expect((spend.kind, spend.amount, spend.category, spend.text, meal.amount, meal.protein), ('spend', 9000, 'food', 'Egg', 3, 18));
    expect(find.textContaining('₹90'), findsOneWidget);
    await check(tester, '45-life-food');
    await tapIt(tester, find.byTooltip('Remove Egg'));
    await tapIt(tester, find.text('Remove the food'));
    expect(find.text('Nothing written for this day.'), findsOneWidget);
    expect(s.latest.any((e) => e.id == spend.id), isTrue, reason: 'the money stays');
    await tester.pageBack();
    await settle(tester);

    await tapIt(tester, find.text('🛒 Groceries & meals'));
    await tester.enterText(find.widgetWithText(TextField, 'What to buy'), 'Milk');
    await tester.enterText(find.widgetWithText(TextField, 'How much (optional)'), '2 L');
    await scrollTo(tester, find.text('What to buy'));
    await tester.tap(find.widgetWithText(QuickButton, 'Add'));
    await settle(tester);
    expect(find.text('1 to buy'), findsOneWidget);
    await tester.tap(find.widgetWithText(CheckboxListTile, 'Milk'));
    await settle(tester);
    expect((s.groceries.single.text, s.groceries.single.qty, s.groceries.single.got), ('Milk', '2 L', true));
    expect(find.text('0 to buy'), findsOneWidget);
    await scrollTo(tester, find.text('Tap to plan'));
    await tapIt(tester, find.text('Tap to plan').first);
    await tester.enterText(find.widgetWithText(TextField, 'What to eat'), 'Poha');
    await tapIt(tester, find.text('Save'));
    expect(s.mealPlans.single.text, 'Poha');
    await scrollTo(tester, find.text('What to buy'));
    await check(tester, '46-life-groceries');
    await tester.pageBack();
    await settle(tester);

    await tapIt(tester, find.text('Customise your planner'));
    await tapIt(tester, find.text('Mood'));
    await tester.enterText(find.widgetWithText(TextField, 'A new part, like Gym log'), 'Gym log');
    await tapIt(tester, find.text('Add part'));
    await sheetTop(tester);
    await check(tester, '47-life-planner');
    await tapIt(tester, find.text('Save'));
    expect(find.text('Mood now'), findsNothing);
    expect(s.planner.own, ['Gym log']);
  });

  testWidgets('health parts in the dark theme at 411 px; a found habit opens its page', (tester) async {
    await phoneSize(tester, width: 411);
    final s = await board(tester, theme: 'dark');
    final t = now.subtract(const Duration(days: 12));
    await tester.runAsync(() async {
      await s.save(Habit.fresh(name: 'No sugar', mode: 'without', start: localDay(t), area: 'personal', now: t, id: 'hb1'));
      final won = Habit.fresh(name: 'Early to bed', mode: 'challenge', days: 7, start: localDay(t), area: 'personal', now: t, id: 'hb2');
      await s.save(won);
      for (var i = 0; i < 7; i++) {
        await s.save(HabitTick.fresh('hb2', localDay(t.add(Duration(days: i))), true, t, 'tick$i'));
      }
      await s.save(Meal.fresh(day: localDay(now), meal: 'lunch', text: 'Rajma, rice and a long list of salad, papad and pickle', place: 'outside', area: 'both', amount: 400, unit: 'g', protein: 18.5, kcal: 520, now: now, id: 'm1'));
    });
    await openMenu(tester, 'Health');
    await check(tester, '48-life-health-dark-411');
    await tapIt(tester, find.text('🍽 Food'));
    await check(tester, '49-life-food-dark-411');
    openDoc(tester.element(find.text('Eaten')), s, searchDocs(s.entries, s.limits, s.others, now).singleWhere((d) => d.title == 'Early to bed'));
    await settle(tester);
    expect(find.text('Level 1 done: all 7 days'), findsOneWidget);
    expect(find.textContaining('12 days without'), findsOneWidget);
    await check(tester, '50-life-habits-dark-411');
    await tapIt(tester, find.text('Start the 14-day challenge'));
    expect(find.text('Level 2 · day 1 of 14 · 0 done'), findsOneWidget);
    expect(find.text('Put away'), findsOneWidget);
  });

  testWidgets('screen time: off until allowed, finished days kept once, limits, and off again', (tester) async {
    await phoneSize(tester);
    final m = FakeMeter();
    final s = await board(tester, meter: m);
    await openMenu(tester, 'Health');
    await tapIt(tester, find.text('📱 Screen time'));
    expect(m.reads, 0, reason: 'nothing is read before it is turned on');
    await check(tester, '58-screen-off');
    await tapIt(tester, find.text('Turn it on'));
    await check(tester, '59-screen-why');
    await tapIt(tester, find.text('Not now'));
    expect((s.phoneSetup, m.settingsOpened), (null, 0));
    await tapIt(tester, find.text('Turn it on'));
    await tapIt(tester, find.text('Continue'));
    expect((s.screenTimeOn, m.settingsOpened, m.reads), (true, 1, 0));
    expect(find.text('One step is left'), findsOneWidget);
    m.allowed = true;
    await tester.runAsync(s.readPhone); // as on coming back to the app
    await settle(tester);
    expect(find.text('Today so far'), findsOneWidget);
    expect(find.text('1 h 15 min'), findsOneWidget);
    expect([for (final d in s.usage) d.day], ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']);
    expect((s.usage.last.minutes, s.usage.last.pickups), (75, 1));
    final kept = s.others.length;
    await tester.runAsync(s.readPhone);
    expect(s.others.length, kept, reason: 'a day is kept once');

    await scrollTo(tester, find.text('Add a limit'));
    await tapIt(tester, find.text('Add a limit'));
    await tapIt(tester, find.text('Set the limit'));
    expect(find.text('Name the limit, like Social media.'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Name, like Social media'), 'Social media');
    await tester.enterText(find.widgetWithText(TextField, 'Minutes a day'), '45');
    await tapIt(tester, find.widgetWithText(CheckboxListTile, 'Instagram'));
    await sheetTop(tester);
    await check(tester, '60-screen-limit');
    await tapIt(tester, find.text('Set the limit'));
    expect((s.usageLimits.single.minutes, s.usageLimits.single.apps.single), (45, (app: 'insta', name: 'Instagram')));
    expect(find.text('Today: 15 min over'), findsOneWidget);
    expect(find.text('Over on 7 of the last 7 days'), findsOneWidget);
    await check(tester, '61-screen-limits');
    await scrollTo(tester, find.text('Today so far'));
    await check(tester, '62-screen-time');

    await tester.pageBack();
    await settle(tester);
    await tester.pageBack();
    await settle(tester);
    await tapIt(tester, find.bySemanticsLabel('Your profile'));
    await scrollTo(tester, find.text('Never read'));
    await check(tester, '63-profile-reads');
    await tapIt(tester, find.byWidgetPredicate((w) => w is Switch && w.value && w.onChanged != null).first);
    expect((s.screenTimeOn, s.usageToday, s.usage.length), (false, null, 7));
    final before = m.reads;
    await tester.runAsync(s.readPhone);
    expect(m.reads, before);
  });

  testWidgets('steps, sleep and heart rate: each asked on its own, a no keeps it off, taken back in Health Connect is said', (tester) async {
    await phoneSize(tester);
    final m = FakeMeter();
    final s = await board(tester, meter: m);
    Finder sw(String label) => find.descendant(of: find.bySemanticsLabel(label), matching: find.byType(Switch));
    List<String> read() => [for (final l in s.healthLogs) if (l.fromPhone) '${l.kind} ${l.day} ${l.value}'];
    await tapIt(tester, find.bySemanticsLabel('Your profile'));
    await scrollTo(tester, find.text('Never read'));
    m.sayYes = false;
    await tapIt(tester, sw('Read steps'));
    expect(find.text('Read steps'), findsOneWidget);
    await check(tester, '64-health-why');
    await tapIt(tester, find.text('Continue'));
    expect(find.text('Health Connect did not allow steps. Nothing is read.'), findsOneWidget);
    expect((s.healthOn.length, m.readKinds.length), (0, 0));

    m.sayYes = true;
    await tapIt(tester, sw('Read steps'));
    await tapIt(tester, find.text('Continue'));
    expect((m.asked.join(' '), m.readKinds.join(' '), read().join()), ('steps steps', 'steps', 'walk 2026-12-15 8123'));
    await tapIt(tester, sw('Read heart rate'));
    await tapIt(tester, find.text('Continue'));
    expect(read(), ['walk 2026-12-15 8123', 'heart 2026-12-15 71']);
    await settle(tester, 5000);
    await check(tester, '65-profile-health');

    m.granted = {'steps'};
    await tester.runAsync(s.readPhone);
    await settle(tester);
    expect(find.text('Health Connect does not allow it now'), findsOneWidget);
    expect(m.readKinds.last, 'steps');
    await tapIt(tester, sw('Read steps'));
    expect(s.healthOn, {'heart'});
    expect(read(), hasLength(2), reason: 'days already kept stay, once each');

    m.healthHere = 'none';
    await tapIt(tester, sw('Read sleep'));
    await tapIt(tester, find.text('Continue'));
    expect(find.textContaining('This phone has no Health Connect.'), findsOneWidget);
    await tester.pageBack();
    await settle(tester);
    await openMenu(tester, 'Health');
    await scrollTo(tester, find.textContaining('counted by the phone'));
    expect(find.text('Yesterday · 52 to 128 · counted by the phone'), findsOneWidget);
    await check(tester, '66-health-counted');
  });

  testWidgets('weekly sit-down: the week against its plan, and a summary only the owner copies or shares', (tester) async {
    final door = FakeDoor(), copied = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied.add((call.arguments as Map)['text'] as String);
      return null;
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    final s = await board(tester, door: door);
    await tester.runAsync(() async {
      await s.save(UsageLimit.fresh(name: 'Calls with Ravi', apps: const [], minutes: 60, now: now, id: 'lim'));
      await s.save(Usage({'type': 'usage', 'id': 'u', 'version': 1, 'created': '2026-12-16T00:00:00.000Z', 'phone': 'a', 'day': '2026-12-15', 'minutes': 150, 'apps': <Json>[]}));
    });
    await settle(tester);
    await tapIt(tester, find.text('Reviews').last);
    await scrollTo(tester, find.text('Weekly sit-down'));
    await check(tester, '67-reviews-sitdown');
    await tapIt(tester, find.text('Weekly sit-down'));
    expect(find.textContaining('Mon 14 Dec to Wed 16 Dec 2026, 3 of 7 days so far'), findsOneWidget);
    await check(tester, '68-sitdown');
    await scrollTo(tester, find.text('Limits to stay under'));
    await scrollTo(tester, find.text('Over · 250%'));
    expect(find.text('Calls with Ravi'), findsOneWidget);
    await check(tester, '69-sitdown-limits');
    await scrollTo(tester, find.text('Nothing is waiting.'));
    await check(tester, '70-sitdown-words');
    await tester.drag(find.byType(Scrollable).first, const Offset(0, 6000));
    await settle(tester);

    await tapIt(tester, find.text('Summary for an AI'));
    await check(tester, '71-sitdown-summary');
    String shown() => tester.widget<TextField>(find.byType(TextField).last).controller!.text;
    expect(shown(), contains('Calls with Person A'));
    expect(shown(), isNot(matches(RegExp('Ravi|Anita|Sunil|Mehta|bank', caseSensitive: false))));
    await tester.ensureVisible(find.text('Include names of people'));
    await settle(tester);
    await tapIt(tester, find.text('Include names of people'));
    expect(shown(), contains('Calls with Ravi'));
    await tapIt(tester, find.text('Include names of people'));
    expect([door.sent, copied], [isEmpty, isEmpty]);
    await tester.ensureVisible(find.text('Copy summary'));
    await settle(tester);
    await check(tester, '72-sitdown-summary-end');
    await tapIt(tester, find.text('Copy summary'));
    expect(copied.single, shown());
    await tapIt(tester, find.text('Share summary'));
    expect(door.sent.single, shown());
    door.works = false;
    await tapIt(tester, find.text('Share summary'));
    expect(find.text('Sharing did not open. Use Copy summary.'), findsOneWidget);
  });

  testWidgets('screen time: a board locked while the phone is read gets nothing written', (tester) async {
    await phoneSize(tester);
    final m = FakeMeter()..allowed = true;
    final s = await board(tester, meter: m);
    await tester.runAsync(() async {
      final gate = Completer<void>();
      m.wait = gate.future;
      final on = s.setScreenTime(true);
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(m.reads, 1);
      s.lock();
      gate.complete();
      await on;
      m.wait = null;
      m.allowed = false;
      await s.unlock(password);
    });
    await settle(tester);
    expect((s.screenTimeOn, s.usage.length, s.usageToday), (true, 0, null));
  });

  testWidgets('inbox: shared while locked, kept after unlocking, opened, used, and filed under a project', (tester) async {
    await phoneSize(tester);
    final door = FakeDoor();
    final s = await board(tester, door: door);
    List<(String, String)> kept() => [for (final x in s.inbox) (x.item.title, x.item.status)];
    s.lock();
    await settle(tester);
    expect(find.textContaining('Something you shared is waiting'), findsNothing);
    door.share('Garden on a small balcony\nhttps://www.instagram.com/reel/DAbc123/?igsh=MTc4');
    await settle(tester);
    expect(find.textContaining('Something you shared is waiting'), findsOneWidget);
    expect(find.textContaining('Garden'), findsNothing, reason: 'nothing of it is shown while locked');
    await check(tester, '51-share-locked');
    await tester.runAsync(() => s.unlock(password));
    await settle(tester);
    expect(find.text('Keep it in the Inbox'), findsOneWidget);
    expect(find.text('Instagram'), findsOneWidget);
    await check(tester, '52-share-sheet');
    await tapIt(tester, find.widgetWithText(ChoiceChip, 'Plan'));
    await tester.enterText(find.widgetWithText(TextField, 'Tags, like garden, diy (optional)'), '#Garden diy');
    await tapIt(tester, find.text('Keep it'));
    expect(kept(), [('Garden on a small balcony', 'new')]);
    expect(s.inbox.single.item.m, containsPair('url', 'https://www.instagram.com/reel/DAbc123/'));
    expect((s.inbox.single.item.idea, s.inbox.single.item.tags.join(' ')), ('plan', 'garden diy'));

    // The same link again is said, and closing it keeps nothing.
    door.share('https://www.instagram.com/reel/DAbc123/?igsh=other');
    await settle(tester);
    expect(find.text('Already in the Inbox (New)'), findsOneWidget);
    await tapIt(tester, find.text('Cancel'));
    expect(s.inbox, hasLength(1));
    expect(s.shared, isNull);

    await openMenu(tester, 'Inbox');
    for (final words in ['Meal prep https://youtu.be/xYz?si=abc', 'Ask Ravi about the plumber', 'A very long title that somebody wrote without stopping about curtains, colours and plants https://example.com/a']) {
      await tapIt(tester, find.text('Keep something'));
      await tester.enterText(find.widgetWithText(TextField, 'Paste a link, or write anything'), words);
      await settle(tester);
      if (words.startsWith('Meal')) {
        expect(find.text('YouTube · Meal prep'), findsOneWidget);
        await check(tester, '53-inbox-add');
      }
      await tapIt(tester, find.text('Keep it'));
    }
    expect(find.text('New 4'), findsOneWidget);
    await check(tester, '54-inbox');
    Finder inCard(String id, String words) => find.descendant(of: find.byKey(ValueKey(id)), matching: find.text(words));
    String idOf(String title) => s.inbox.firstWhere((x) => x.item.title == title).item.id;
    final meal = idOf('Meal prep'), plumber = idOf('Ask Ravi about the plumber'), garden = idOf('Garden on a small balcony');

    await scrollTo(tester, inCard(meal, 'Meal prep'));
    await tester.tap(inCard(meal, 'Meal prep'));
    await settle(tester);
    expect(door.opened, ['https://youtu.be/xYz']);
    door.works = false;
    await tester.tap(inCard(meal, 'Meal prep'));
    await settle(tester);
    expect(find.text('The link could not be opened on this phone.'), findsOneWidget);

    await tapIt(tester, inCard(meal, 'Make a task'));
    expect(s.latest.where((e) => e.kind == 'task' && e.text == 'Meal prep https://youtu.be/xYz'), hasLength(1));
    await scrollTo(tester, inCard(plumber, 'Plan a time'));
    await tapIt(tester, inCard(plumber, 'Plan a time'));
    await tapIt(tester, find.text('OK'));
    await tapIt(tester, find.text('OK'));
    final plan = s.latest.singleWhere((e) => e.text == 'Ask Ravi about the plumber');
    expect((plan.kind, plan.day, plan.time), ('schedule', localDay(now), '18:00'));
    await scrollTo(tester, inCard(garden, 'File under a project'));
    await tapIt(tester, inCard(garden, 'File under a project'));
    await tapIt(tester, find.text('Flat interiors'));
    expect(s.inbox.where((x) => x.item.status == 'used'), hasLength(3));
    await scrollTo(tester, find.text('Used 3'));
    await tapIt(tester, find.text('Used 3'));
    await scrollTo(tester, inCard(garden, '#garden  #diy  Project: Flat interiors'));
    await tapIt(tester, inCard(garden, 'Edit'));
    await tester.enterText(find.widgetWithText(TextField, 'Note (optional)'), 'Try in February');
    await tapIt(tester, find.text('Save the change'));
    expect(s.inbox.firstWhere((x) => x.item.id == garden).item.note, 'Try in February');
    await tester.pageBack();
    await settle(tester);
    await openMenu(tester, 'Projects');
    await scrollTo(tester, find.text('FROM THE INBOX'));
    expect(find.text('Garden on a small balcony'), findsOneWidget);
    await check(tester, '55-project-links');
  });

  testWidgets('inbox in the dark theme at 411 px; an empty box says what to do; a found item opens its list', (tester) async {
    await phoneSize(tester, width: 411);
    final s = await board(tester, theme: 'dark');
    await openMenu(tester, 'Inbox');
    expect(find.textContaining('Nothing waiting.'), findsOneWidget);
    await tapIt(tester, find.text('Keep something'));
    await tapIt(tester, find.text('Keep it'));
    expect(find.text('Paste a link or write something first.'), findsOneWidget);
    await check(tester, '56-inbox-add-dark-411');
    await tapIt(tester, find.text('Cancel'));
    await tester.runAsync(() async {
      final i = InboxItem.fresh(title: 'Curtains', url: 'https://example.com/c', note: 'Green ones', idea: 'money', area: 'both', now: now, id: 'in1');
      await s.save(i);
      await s.save(i.changed(now, {'status': 'away'}));
      await s.save(InboxItem.fresh(title: 'Lamp', idea: 'plan', area: 'both', now: now, id: 'in2'));
    });
    openDoc(tester.element(find.text('Inbox').first), s, searchDocs(s.entries, s.limits, s.others, now).singleWhere((d) => d.title == 'Curtains'));
    await settle(tester);
    expect(find.text('Green ones'), findsOneWidget);
    await check(tester, '57-inbox-dark-411');
    await tapIt(tester, find.text('Back to New'));
    expect(find.text('New 2'), findsOneWidget);
    await tapIt(tester, find.text('New 2'));
    await tapIt(tester, find.text('Idea for: Anything'));
    await tapIt(tester, find.text('Plan').last);
    expect((find.text('Lamp').evaluate().length, find.text('Curtains').evaluate().length), (1, 0));
  });

  testWidgets('every list has its search box', (tester) async {
    await phoneSize(tester);
    await board(tester);
    for (final tab in ['Finance', 'Projects', 'People', 'Reviews']) {
      tab == 'People' ? await openPeople(tester) : await tapIt(tester, find.text(tab).last);
      expect(find.text('Search $tab'), findsOneWidget);
      await check(tester, '38-box-${tab.toLowerCase()}');
    }
    for (final (item, tab) in [('Tasks board', 'Tasks'), ('Inbox', 'Inbox'), ('Decisions', 'Decisions'), ('Health', 'Health'), ('Bylaws', 'Bylaws')]) {
      await openMenu(tester, item);
      expect(find.text('Search $tab'), findsOneWidget);
      await check(tester, '39-box-${tab.toLowerCase()}');
      await tester.pageBack();
      await settle(tester);
    }
  });
}
