import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'fake_server.dart';
import 'package:prfc_app/src/sync.dart';

StoredRecord rec(String id, int bytes) => StoredRecord(id, 1, Uint8List(bytes));

void main() {
  test('the phone sends what it wrote, fetches what others wrote, and does both only once', () async {
    final server = FakeServer();
    final phone = MemoryStore();
    final other = MemoryStore();
    await phone.add(rec('p1', 10));
    await other.add(rec('o1', 10));
    await other.add(rec('o2', 10));
    await syncOnce(other, Api('http://x/', 'tok-o', client: server.client()));

    final api = Api('http://x', 'tok-p', client: server.client());
    final first = await syncOnce(phone, api);
    expect(first.pushed, 1);
    expect(first.pulled.map((r) => r.id), ['o1', 'o2']);
    expect(server.auth.last, 'Bearer tok-p');
    expect(await phone.getCursor(), 3);

    final again = await syncOnce(phone, api);
    expect(again.pushed, 0);
    expect(again.pulled, isEmpty);
    expect((await phone.all()).length, 3);
  });

  test('big pushes are cut to stay under the server size limit; pulls follow `more`', () async {
    final server = FakeServer()..pageCap = 2;
    final phone = MemoryStore();
    for (var i = 0; i < 5; i++) {
      await phone.add(rec('big$i', 400 * 1024));
    }
    await syncOnce(phone, Api('http://x', 't', client: server.client()));
    expect(server.pushes, [2, 2, 1]);

    final fresh = MemoryStore();
    final res = await syncOnce(fresh, Api('http://x', 't', client: server.client()));
    expect(res.pulled.length, 5);
  });

  test('pairing: the right code gives the phone its own login; a wrong one is refused in words', () async {
    final server = FakeServer();
    final link = await completePairing('http://x/', '123456', 'Phone', client: server.client());
    expect((link.base, link.token, link.deviceId), ('http://x', 'tok-2', 'dev-2'));
    await expectLater(
      completePairing('http://x', '000000', 'Phone', client: server.client()),
      throwsA(isA<ApiError>().having((e) => e.message, 'message', 'That code is wrong or has run out.')),
    );
  });

  test('the QR code from the website is read; anything else is refused', () {
    final header = base64Encode(List.filled(175, 7));
    final ok = jsonEncode({'prfc': 1, 'server': 'https://prfc.example', 'code': '123456', 'header': header});
    final p = PairingCode.parse(ok)!;
    // A board with an address of its own: the phone talks to exactly that address.
    expect(PairingCode.parse('{"prfc":1,"server":"https://prashant-g.prfc.in","code":"ABC","header":"AQID"}')!.server, 'https://prashant-g.prfc.in');
    expect((p.server, p.code, p.header.length), ('https://prfc.example', '123456', 175));
    for (final bad in [
      'hello',
      jsonEncode({'prfc': 2, 'server': 'https://a.b', 'code': '1', 'header': header}),
      jsonEncode({'prfc': 1, 'server': 'javascript:alert(1)', 'code': '1', 'header': header}),
      jsonEncode({'prfc': 1, 'server': 'https://a.b', 'code': '1', 'header': '***'}),
      jsonEncode({'prfc': 1, 'server': 'https://a.b', 'code': '1', 'header': ''}),
    ]) {
      expect(PairingCode.parse(bad), isNull, reason: bad);
    }
  });

  test('an old "profile" record the server refuses stays on the phone but is never sent; sync goes on', () async {
    final server = FakeServer();
    final phone = MemoryStore();
    await phone.add(rec('profile', 50));
    await phone.add(rec('p1', 50));
    final r = await syncOnce(phone, Api('http://x', 't', client: server.client()));
    expect(r.pushed, 1);
    expect(await phone.pending(10), isEmpty);
    expect((await phone.all()).map((x) => x.id), containsAll(['profile', 'p1']));
  });
}
