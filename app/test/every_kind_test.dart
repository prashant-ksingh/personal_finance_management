// Every record the phone can save must be one the server takes (2026-12-17: a profile with the id
// "profile" was refused and stopped every sync). The website's twin: web/src/every-kind.test.ts.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/rust/api/crypto.dart';
import 'package:prfc_app/src/rust/frb_generated.dart';
import 'package:prfc_app/src/sync.dart';

import 'app_flow_test.dart' show ListReminders, MemoryPhoneStore;
import 'every_kind.dart';

void main() {
  final now = DateTime(2026, 12, 17, 21, 30);
  setUpAll(() => RustLib.init(externalLibrary: ExternalLibrary.open('../target/release/prfc_bridge.dll')));

  test('one of every kind, saved by the app: the server takes it, and it opens again unchanged', () async {
    final created = await Vault.create(password: 'correct horse', mKib: 19456, t: 1, p: 1);
    final store = MemoryPhoneStore();
    await store.setHeader(created.header);
    await store.setLink(ServerLink('http://x', 'tok', 'd'));
    final sent = <Map<String, Object?>>[];
    final client = MockClient((req) async {
      if (req.method == 'GET') return http.Response('{"records":[],"next":0}', 200);
      final rows = ((jsonDecode(req.body) as Map)['records'] as List).cast<Map<String, Object?>>();
      sent.addAll(rows);
      return http.Response(jsonEncode({'accepted': rows.length, 'duplicates': []}), 200);
    });
    final s = AppState(store: store, reminders: ListReminders(), api: (l) => Api(l.base, l.token, client: client), clock: () => now);
    await s.start();
    await s.unlock('correct horse');
    final all = oneOfEveryKind(now, s.newId);
    for (final r in all) {
      await s.save(r);
    }
    await s.syncNow();
    await s.syncNow();
    expect(s.syncNote, '');
    expect(sent, hasLength(all.length));

    // The server's rules: PushBody in backend/src/routes.rs, check_envelope_format in prfc-crypto.
    final uuid = RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
    final vault = await Vault.unlock(header: created.header, password: 'correct horse');
    final opened = <String, Object?>{};
    for (final r in sent) {
      final id = r['id'] as String;
      final version = r['version'] as int;
      expect(id, matches(uuid));
      expect(version, greaterThanOrEqualTo(1));
      final bytes = base64Decode(r['envelope'] as String);
      expect(bytes.length, greaterThanOrEqualTo(41));
      expect(bytes.first, 1);
      final plain = vault.openRecord(recordId: id, version: BigInt.from(version), envelope: bytes);
      expect(decode(plain, id, version), isNotNull, reason: utf8.decode(plain));
      opened['$id:$version'] = jsonDecode(utf8.decode(plain));
    }
    for (final r in all) {
      final j = jsonDecode(jsonEncode(jsonOf(r))) as Map;
      expect(opened['${j['id']}:${j['version']}'], j);
    }
  });

  test('the list is complete: a new kind of record must be added to it', () {
    final made = oneOfEveryKind(now, () => 'x').map(jsonOf).toList();
    final declared = {
      for (final f in Directory('lib/src').listSync().whereType<File>())
        for (final m in RegExp(r"'type': '(\w+)'").allMatches(f.readAsStringSync())) m[1]!,
    };
    expect(declared.length, greaterThan(8));
    expect({for (final m in made) if (m['type'] != null) m['type']}, declared);
    expect({for (final m in made) if (m['type'] == null) m['kind']}, {...kinds, 'budget', 'received'});
  });
}
