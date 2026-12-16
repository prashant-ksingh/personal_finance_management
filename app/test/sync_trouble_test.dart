// When sync goes wrong (2026-12-17): one refused record must not hold up the rest, and the
// reason is shown in plain words. The same rules as the website (web/src/sync.test.ts).

import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:prfc_app/src/sync.dart';

import 'fake_server.dart';

void main() {
  StoredRecord rec(String id) => StoredRecord(id, 1, Uint8List(41)..fillRange(0, 41, 1));
  Api api(FakeServer s) => Api('http://x', 'tok', client: s.client());

  for (final status in [400, 413, 422]) {
    test('a record the server refuses ($status) stays here, is counted, and everything else goes', () async {
      final store = MemoryStore();
      final server = FakeServer()
        ..refuseWith = status
        ..refuse = (id) => id.startsWith('bad');
      for (var i = 0; i < 20; i++) {
        await store.add(rec(i == 3 || i == 11 ? 'bad$i' : 'r$i'));
      }
      final first = await syncOnce(store, api(server));
      expect((first.pushed, first.refused), (18, 2));
      expect((await store.pending(50)).map((r) => r.id), ['bad3', 'bad11']);
      await store.add(rec('later'));
      server.rows.add((19, 'web-1', 1, 'AQEB'));
      final second = await syncOnce(store, api(server));
      expect((second.pushed, second.refused), (1, 2));
      expect(second.pulled.map((r) => r.id), contains('web-1'));
      server.refuse = (_) => false;
      final third = await syncOnce(store, api(server));
      expect((third.pushed, third.refused), (2, 0));
    });
  }

  test('more refused records than one push holds still do not block the rest', () async {
    final store = MemoryStore();
    final server = FakeServer()..refuse = (id) => id.startsWith('bad');
    for (var i = 0; i < pushBatch + 5; i++) {
      await store.add(rec('bad$i'));
    }
    await store.add(rec('good'));
    final res = await syncOnce(store, api(server));
    expect((res.pushed, res.refused), (1, pushBatch + 5));
  });

  test('other failures do not count as refused: the round stops and nothing is marked sent', () async {
    for (final status in [401, 429, 500, 503]) {
      final store = MemoryStore();
      final server = FakeServer()
        ..refuseWith = status
        ..refuse = (_) => true;
      await store.add(rec('a'));
      await expectLater(syncOnce(store, api(server)), throwsA(isA<ApiError>().having((e) => e.status, 'status', status)));
      expect(server.pushes, [1]);
      expect(await store.pending(10), hasLength(1));
    }
  });

  test('an answer that is not from our server (a Wi-Fi sign-in page) never counts as sent', () async {
    final store = MemoryStore();
    await store.add(rec('a'));
    final page = FakeServer()..instead = http.Response('<html>Sign in</html>', 200);
    await expectLater(syncOnce(store, api(page)), throwsA(isA<ApiError>()));
    expect(await store.pending(10), hasLength(1));
    await expectLater(api(page).pull(0, 10), throwsA(isA<ApiError>()));
  });

  test('why a sync failed, in plain words; never what the record holds', () async {
    Future<String> why(http.Client c) async {
      try {
        await Api('http://x', 'tok', client: c).pull(0, 1);
      } catch (e) {
        return syncProblem(e);
      }
      return 'no error';
    }

    Future<String> said(int status, [String body = '{"error":"secret detail"}']) => why(MockClient((_) async => http.Response(body, status)));
    expect(await why(MockClient((_) async => throw http.ClientException('refused'))), startsWith('No connection to the server.'));
    expect(await said(401), startsWith('This phone was removed from the board.'));
    expect(await said(429), startsWith('The server asked us to wait.'));
    expect(await said(500), startsWith('The server has a problem.'));
    expect(await said(503), startsWith('The server has a problem.'));
    expect(await said(404), startsWith('The server did not accept the request.'));
    expect(await said(200, '<html>'), startsWith('Something other than the PRFC server answered.'));
    expect(syncProblem(StateError('disk')), startsWith('Something went wrong on this device.'));
    for (final s in [401, 429, 500, 404]) {
      expect(await said(s), isNot(contains('secret detail')));
    }
  });
}
