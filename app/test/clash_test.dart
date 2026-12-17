// The same record changed on two devices before either synced (W3 item 4), with the real app state
// and the real encryption: the one that syncs last keeps its version, says so once, and both end
// the same. The website's twin: web/src/clash.test.ts.

import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/rust/api/crypto.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/sync.dart';
import 'package:prfc_app/src/tasks.dart';

import 'app_flow_test.dart' show ListReminders, MemoryPhoneStore;
import 'fake_server.dart';

const password = 'correct horse';
const decoyPassword = 'harmless words';

void main() {
  late Uint8List header;
  late FakeServer server;
  final now = DateTime(2026, 12, 17, 10);

  setUpAll(() async {
    await RustLib.init(externalLibrary: ExternalLibrary.open('../target/release/prfc_bridge.dll'));
    final created = await Vault.create(password: password, mKib: 19456, t: 1, p: 1);
    final v = await Vault.unlock(header: created.header, password: password);
    header = await v.setDecoy(header: created.header, decoyPassword: decoyPassword, mKib: 19456, t: 1, p: 1);
  });
  setUp(() => server = FakeServer());

  Future<AppState> device({String open = password, MemoryPhoneStore? shared}) async {
    final store = shared ?? MemoryPhoneStore();
    await store.setHeader(header);
    await store.setLink(ServerLink('http://x', 'tok', 'd'));
    final s = AppState(store: store, reminders: ListReminders(), api: (l) => Api(l.base, l.token, client: server.client()), clock: () => now);
    await s.start();
    await s.unlock(open);
    await s.syncNow();
    return s;
  }

  /// Saves without the sync that follows every save: the device is offline.
  Future<void> offline(AppState s, Object r) async {
    server.down = true;
    await s.save(r);
    await s.syncNow();
    server.down = false;
  }

  Entry only(AppState s) => s.latest.single;

  test('the last to sync keeps its version; both end the same; the note comes once', () async {
    final a = await device();
    final t = newEntry(area: 'both', kind: 'task', text: 'Call the bank', now: now, id: a.newId());
    await a.save(t);
    await a.syncNow();
    final b = await device();
    expect(only(b).text, 'Call the bank');

    await offline(a, updateTask(t, now, text: 'From A'));
    await offline(b, updateTask(t, now, text: 'From B'));
    await a.syncNow();
    await b.syncNow();
    expect(a.clash, '');
    expect(b.clash, "Your task was also changed on another device. This device's version was kept.");
    b.clashSeen();
    await a.syncNow();
    expect((only(a).text, only(a).version), ('From B', 3));
    expect(only(b).toJson(), only(a).toJson());
    final held = server.rows.length;
    for (final s in [a, b, a, b]) {
      await s.syncNow();
      expect((s.clash, s.syncNote), ('', ''));
    }
    expect(server.rows.length, held, reason: 'nothing goes back and forth');
  });

  test('the profile renamed on one device and its theme changed on the other', () async {
    final a = await device();
    final b = await device();
    await offline(a, a.profile.update(now, name: 'Prashant'));
    await offline(b, b.profile.update(now, theme: 'dark'));
    await a.syncNow();
    await b.syncNow();
    expect(b.clash, startsWith('Your profile was also changed'));
    await a.syncNow();
    expect(a.profile.m, b.profile.m);
    expect(a.profile.theme, 'dark');
  });

  test('a name saved in one board of the phone does not collide with the other board', () async {
    final store = MemoryPhoneStore();
    final real = await device(shared: store);
    await real.save(real.profile.update(now, name: 'Prashant'));
    await real.syncNow();
    real.lock();
    final decoy = await device(open: decoyPassword, shared: store);
    expect(decoy.profile.name, '');
    await decoy.save(decoy.profile.update(now, name: 'Guest'));
    await decoy.syncNow();
    expect((decoy.profile.name, decoy.clash, decoy.syncNote), ('Guest', '', ''));
    decoy.lock();
    await decoy.unlock(decoyPassword);
    expect(decoy.profile.name, 'Guest', reason: 'it was really stored');
    await real.unlock(password);
    expect(real.profile.name, 'Prashant');
    expect((await device()).profile.name, 'Prashant');
  });

  test('two devices, different boards, same version: each board keeps its own name, without a note', () async {
    final real = await device();
    final decoy = await device(open: decoyPassword);
    await offline(decoy, decoy.profile.update(now, name: 'Guest'));
    await offline(real, real.profile.update(now, name: 'Prashant'));
    await decoy.syncNow();
    await real.syncNow();
    await decoy.syncNow();
    expect((real.clash, decoy.clash), ('', ''));
    expect((real.profile.name, decoy.profile.name), ('Prashant', 'Guest'));
    expect((await device()).profile.name, 'Prashant');
  });
}
