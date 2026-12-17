// The Inbox: the same cases as the website (web/src/inbox.test.ts, share-cases.json).

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/inbox.dart';
import 'package:prfc_app/src/model.dart';

void main() {
  final now = DateTime(2026, 12, 17, 10);
  InboxItem item(String title, {String? url, String id = 'i1', DateTime? at, String note = '', String? idea, List<String> tags = const []}) =>
      InboxItem.fresh(title: title, url: url, note: note, idea: idea, tags: tags, area: 'personal', now: at ?? now, id: id);
  Matcher says(String words) => throwsA(isA<ArgumentError>().having((e) => '${e.message}', 'message', contains(words)));

  test('what is shared is read the same as on the website', () {
    final cases = ((jsonDecode(File('../web/src/share-cases.json').readAsStringSync()) as Map)['cases'] as List).cast<Map<String, Object?>>();
    expect(cases.length, greaterThan(10));
    for (final c in cases) {
      final r = readShared(c['text'] as String, c['subject'] as String? ?? '');
      expect((r.title, r.url, r.note), (c['title'], c['url'], c['note']), reason: '${c['name']}');
      if (r.url != null) expect(sourceOf(r.url!), c['source'], reason: '${c['name']}');
    }
  });

  test('a very long first line is cut for the title and kept whole in the note', () {
    final long = 'word ' * 100;
    final r = readShared('$long\nrest');
    expect(r.title.length, 200);
    expect(r.title.endsWith('…'), isTrue);
    expect(r.note, '${long.trim()}\nrest');
  });

  test('tags: no #, small letters, once each, ten at most', () {
    expect(readTags('#Garden, home  home ##DIY,'), ['garden', 'home', 'diy']);
    expect(readTags(List.generate(20, (i) => 't$i').join(' ')), hasLength(10));
    expect(readTags(' # , '), isEmpty);
  });

  test('wrong input is said in words', () {
    expect(() => item('  '), says('Paste a link or write something first.'));
    expect(() => item('x' * 201), says('under 200'));
    expect(() => item('x', url: 'javascript:alert(1)'), says('https://'));
    expect(() => item('x', note: 'n' * 5001), says('under 5,000'));
  });

  test('a changed item keeps its place; the newest is first; empty fields are not stored', () {
    final a = item('First', url: 'https://a.example/1', idea: 'plan', at: DateTime(2026, 12, 1));
    final b = item('Second', id: 'i2');
    expect(b.m.containsKey('url') || b.m.containsKey('idea'), isFalse);
    final used = a.changed(now.add(const Duration(days: 1)), {'status': 'used', 'projectId': 'p1', 'idea': null});
    expect(used.version, 2);
    expect(used.m.containsKey('idea'), isFalse);
    final list = inboxList([a, used, b]);
    expect([for (final x in list) (x.item.title, x.item.status)], [('Second', 'new'), ('First', 'used')]);
    expect(list.last.since, a.created);
    expect(sameLink(list, 'https://a.example/1')?.id, 'i1');
    expect(sameLink(list, 'https://a.example/2'), isNull);
    expect(sameLink(list, null), isNull);
    expect((a.words, b.words), ('First https://a.example/1', 'Second'));
  });

  test('only a sound record is read back', () {
    final good = item('Reel', url: 'https://a.example/1', idea: 'learn', tags: ['x'], note: 'n').m;
    Rec? read(Json m) => decodeOther(Json.of(jsonDecode(jsonEncode(m)) as Json), 'i1', 1);
    expect(read(good), isA<InboxItem>());
    for (final bad in <Json>[
      {'title': ''}, {'title': 7}, {'url': 'javascript:alert(1)'}, {'url': 'https://a b'}, {'note': null}, {'idea': 'other'}, {'tags': 'x'}, {'tags': [1]}, {'tags': ['']},
      {'area': 'home'}, {'status': 'gone'}, {'madeId': ''}, {'projectId': 5},
    ]) {
      expect(read({...good, ...bad}), isNull, reason: '$bad');
    }
  });
}
