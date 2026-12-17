// The phone app's flow with the real encryption (Windows build of the bridge) and a fake
// server with the real server's rules:
//   cargo build -p prfc_bridge --release   (from the repo root), then flutter test (from app/)

import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/rust/api/crypto.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/sync.dart';

import 'fake_server.dart';

class MemoryPhoneStore extends MemoryStore implements PhoneStore {
  Uint8List? _header;
  ServerLink? _link;
  @override
  Future<Uint8List?> header() async => _header;
  @override
  Future<void> setHeader(Uint8List h) async => _header = h;
  @override
  Future<ServerLink?> link() async => _link;
  @override
  Future<void> setLink(ServerLink l) async => _link = l;
}

class ListReminders implements Reminders {
  List<Alert> scheduled = [];
  @override
  Future<void> replaceAll(List<Alert> alerts) async => scheduled = alerts;
}

/// The phone's fingerprint store: kept in memory; [allow] stands in for the finger on the sensor.
class FakeFingerprint implements FingerprintKey {
  String? saved;
  bool allow = true;
  @override
  Future<bool> available() async => true;
  @override
  Future<String?> read() async => allow ? saved : throw StateError('cancelled');
  @override
  Future<void> save(String password) async => saved = password;
  @override
  Future<void> forget() async => saved = null;
  @override
  Future<bool> isSet() async => saved != null;
}

const password = 'correct horse battery 2026';
final now = DateTime(2026, 12, 15, 10, 0);

void main() {
  late CreatedVault created;
  late FakeServer server;

  setUpAll(() async {
    await RustLib.init(externalLibrary: ExternalLibrary.open('../target/release/prfc_bridge.dll'));
    created = await Vault.create(password: password, mKib: 19456, t: 1, p: 1);
  });
  setUp(() => server = FakeServer());

  AppState phone(MemoryPhoneStore store, ListReminders r, {FingerprintKey? finger}) => AppState(
        store: store,
        reminders: r,
        fingerprint: finger,
        api: (l) => Api(l.base, l.token, client: server.client()),
        pair: (b, c, n) => completePairing(b, c, n, client: server.client()),
        clock: () => now,
      );

  /// What the website has already synced: one entry from the board (sealed with the same vault).
  Future<void> websiteWrote(String text) async {
    final v = await Vault.unlock(header: created.header, password: password);
    final e = newEntry(area: 'professional', kind: 'task', text: text, now: now, id: 'web-1');
    final env = v.sealRecord(recordId: e.id, version: BigInt.one, plaintext: encode(e));
    await Api('http://x', 'web', client: server.client()).push([StoredRecord(e.id, 1, env)]);
  }

  test('QR pairing, wrong and right password, the website\'s records, a new item sealed and sent, lock forgets', () async {
    await websiteWrote('Send the invoice');
    final store = MemoryPhoneStore();
    final reminders = ListReminders();
    final s = phone(store, reminders);
    await s.start();
    expect(s.paired, isFalse);

    final qr = PairingCode.parse(jsonEncode({'prfc': 1, 'server': 'http://x', 'code': '123456', 'header': base64Encode(created.header)}))!;
    await s.pairWithQr(qr);
    expect(s.paired, isTrue);
    expect((await store.link())!.token, 'tok-2');

    await expectLater(s.unlock('wrong password'), throwsA(isA<StateError>()));
    expect(s.unlocked, isFalse);
    await s.unlock(password);
    await s.syncNow();
    expect(s.entries.map((e) => e.text), ['Send the invoice']);

    await s.add(newEntry(area: 'both', kind: 'schedule', text: 'Dentist on MG Road', now: now, id: s.newId(), time: '16:30'));
    expect(reminders.scheduled.map((a) => a.title), containsAll(['In 10 minutes: 16:30', 'Now: 16:30', 'Weekly sit-down']));
    for (final k in ['morning', 'due', 'sunday']) {
      await s.setReminder(k, false);
    }
    expect(reminders.scheduled.map((a) => a.title), ['In 10 minutes: 16:30', 'Now: 16:30']);
    await s.syncNow();
    expect(server.rows.length, 2);
    final sent = utf8.decode(base64Decode(server.rows.last.$4), allowMalformed: true);
    expect(sent.contains('Dentist'), isFalse, reason: 'only ciphertext reaches the server');
    final kept = (await store.all()).map((r) => utf8.decode(r.envelope, allowMalformed: true)).join();
    expect(kept.contains('Dentist'), isFalse, reason: 'the phone keeps records sealed');

    s.lock();
    expect(s.unlocked, isFalse);
    expect(s.entries, isEmpty);
    await expectLater(s.add(newEntry(area: 'both', kind: 'note', text: 'x', now: now, id: s.newId())), throwsA(isA<StateError>()));
  });

  test('typed codes: the recovery code finds the header backup; a typo is refused before the pairing code is spent', () async {
    final backup = await sealHeaderBackup(code: created.recoveryCode, header: created.header);
    await Api('http://x', 'web', client: server.client()).push([StoredRecord(backup.$1, 1, backup.$2)]);
    await websiteWrote('Call the bank');

    final typo = phone(MemoryPhoneStore(), ListReminders());
    await expectLater(typo.pairWithCodes('http://x', '123456', 'NOT-A-REAL-CODE'), throwsA(anything));
    expect(server.auth.where((a) => a == null).length, 0, reason: 'the pairing code was not used');

    final store = MemoryPhoneStore();
    final s = phone(store, ListReminders());
    await s.pairWithCodes('http://x', '123456', created.recoveryCode);
    expect(await store.header(), created.header);
    await s.unlock(password);
    await s.syncNow();
    expect(s.entries.map((e) => e.text), ['Call the bank']);
  });

  test('a wrong pairing code is refused in words and the phone stays unlinked', () async {
    final s = phone(MemoryPhoneStore(), ListReminders());
    final qr = PairingCode.parse(jsonEncode({'prfc': 1, 'server': 'http://x', 'code': '999999', 'header': base64Encode(created.header)}))!;
    await expectLater(s.pairWithQr(qr), throwsA(isA<ApiError>().having((e) => e.message, 'message', 'That code is wrong or has run out.')));
    expect(s.paired, isFalse);
  });

  PairingCode qr() => PairingCode.parse(jsonEncode({'prfc': 1, 'server': 'http://x', 'code': '123456', 'header': base64Encode(created.header)}))!;

  test('fingerprint: turned on only with the right password; opens the board; turned off forgets it', () async {
    final finger = FakeFingerprint();
    final s = phone(MemoryPhoneStore(), ListReminders(), finger: finger);
    await s.start();
    await s.pairWithQr(qr());
    expect(await s.fingerprintReady(), isFalse);
    await expectLater(s.turnOnFingerprint('wrong password'), throwsA(isA<StateError>()));
    expect(finger.saved, isNull);
    await s.turnOnFingerprint(password);
    expect(await s.fingerprintReady(), isTrue);

    await s.unlockWithFingerprint();
    expect(s.unlocked, isTrue);
    s.lock();
    finger.allow = false;
    await expectLater(s.unlockWithFingerprint(), throwsA(isA<StateError>()));
    expect(s.unlocked, isFalse);

    await s.turnOffFingerprint();
    expect(finger.saved, isNull);
    expect(await s.fingerprintReady(), isFalse);
  });

  test('people and the profile are sealed, kept and read back after a lock', () async {
    final store = MemoryPhoneStore();
    final s = phone(store, ListReminders());
    await s.start();
    await s.pairWithQr(qr());
    await s.unlock(password);
    final ravi = Person.fresh(name: 'Ravi', relation: 'friend', now: now, id: s.newId());
    await s.save(ravi);
    await s.save(ravi.update(now, colour: 'red', monthlyLimit: 0));
    await s.save(s.profile.update(now, name: 'Prashant'));
    s.lock();
    expect(s.others, isEmpty);
    await s.unlock(password);
    expect(s.people.single.colour, 'red');
    expect(s.profile.name, 'Prashant');
    final kept = (await store.all()).map((r) => utf8.decode(r.envelope, allowMalformed: true)).join();
    expect(kept.contains('Ravi'), isFalse, reason: 'the phone keeps records sealed');
  });
}
