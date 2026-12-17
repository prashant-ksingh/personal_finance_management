// The phone's side of the phone ↔ website round trip through the real server. Runs only from
// web/e2e/roundtrip.e2e.mjs (npm run e2e:phone), which starts the server and the website's side.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/sync.dart';

import 'app_flow_test.dart' show ListReminders, MemoryPhoneStore;
import 'every_kind.dart';

void main() {
  final dir = Platform.environment['PRFC_ROUNDTRIP_DIR'];
  Object? read(String f) => jsonDecode(File('$dir/$f').readAsStringSync());

  test('the phone reads everything the website saved, and sends one of every kind', skip: dir == null ? 'run by npm run e2e:phone' : false, () async {
    await RustLib.init(externalLibrary: ExternalLibrary.open('../target/release/prfc_bridge.dll'));
    final link = read('link.json') as Map;
    final head = read('header.json') as Map;
    final store = MemoryPhoneStore();
    await store.setHeader(base64Decode(head['header'] as String));
    await store.setLink(ServerLink(link['base'] as String, link['phone'] as String, 'd'));
    final s = AppState(store: store, reminders: ListReminders());
    await s.start();
    await s.unlock(head['password'] as String);
    await s.syncNow();
    expect(s.syncNote, '');

    // Bills stay locked on the phone and are only passed on; everything else opens.
    final website = (read('website.json') as List).cast<Map<String, Object?>>();
    bool bill(Map m) => '${m['type']}'.startsWith('file');
    final shown = {for (final r in [...s.entries, ...s.limits, ...s.others]) '${jsonOf(r)['id']}:${jsonOf(r)['version']}': jsonDecode(jsonEncode(jsonOf(r)))};
    // The profile, the planner and the labels have one id on every device, so both sides share them.
    expect(shown, {for (final m in website) if (!bill(m)) '${m['id']}:${m['version']}': m});
    expect((await store.all()).length, website.length);

    final mine = oneOfEveryKind(DateTime.now(), s.newId).where((r) => !['profile', 'planner', 'labels'].contains(jsonOf(r)['type'])).toList()
      ..add(s.profile.update(DateTime.now(), theme: 'dark'))
      ..add(s.labels.changed(DateTime.now(), [...s.labels.list, (name: 'Phone', colour: 'purple')]))
      ..add(s.planner.changed(DateTime.now(), off: ['mood'], own: ['Gym log', 'Reading']));
    for (final r in mine) {
      await s.save(r);
    }
    await s.syncNow();
    await s.syncNow();
    expect((s.syncNote, s.sync), ('', SyncState.idle));
    expect(await store.pending(10), isEmpty);
    File('$dir/phone.json').writeAsStringSync(jsonEncode(mine.map(jsonOf).toList()));
  });
}
