// The search rules, on the same cases as the website (web/src/search-cases.json).

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/search.dart';

void main() {
  final shared = jsonDecode(File('../web/src/search-cases.json').readAsStringSync()) as Map<String, Object?>;
  final docs = [
    for (final d in (shared['docs'] as List).cast<Map<String, Object?>>())
      Doc(id: d['id'] as String, tab: d['tab'] as String, title: d['title'] as String, text: d['text'] as String, at: d['at'] as String, amount: d['amount'] as int?),
  ];
  final cases = (shared['cases'] as List).cast<Map<String, Object?>>();

  test('the shared cases are there', () => expect(cases.length, greaterThan(30)));

  final ix = SearchIndex(docs);
  for (final c in cases) {
    final tab = c['tab'] as String?, exact = c['exact'] == true;
    test('"${c['q']}"${tab == null ? '' : ' in $tab'}${exact ? ', as typed' : ''}', () {
      final a = search(ix, c['q'] as String, tab: tab, exact: exact);
      expect((a.mode.name, a.hits.map((d) => d.id).toList().toString(), a.options.toString()), (c['mode'], '${c['hits']}', '${c['options'] ?? []}'));
      if (c['used'] != null) expect(a.used, c['used']);
    });
  }

  test('words: case, accents, punctuation and amounts', () {
    expect(words("Ravi's CAFÉ — ₹1,50,000 or 1.5k, 2.50!"), ['ravi', 'cafe', '150000', 'or', '1500', '2.5']);
    expect(words('यह नोट 12 4th'), ['यह', 'नोट', '12', '4th']);
  });

  test('marks: the part that fits, nothing else, and the text is never changed', () {
    List<String> on(String t, String q) => [for (final m in marks(t, q)) if (m.on) m.text];
    expect(on('Salary for Ravi', 'sal ravi'), ['Sal', 'Ravi']);
    expect(on('Café ₹15,000', 'cafe 15000'), ['Café', '15,000']);
    expect(on('Nothing here', 'zzz'), isEmpty);
    for (final t in ['Salary — ₹15,000.', '<b>Ravi</b>', '', '  a  ']) {
      expect(marks(t, 'ravi sal 15000').map((m) => m.text).join(), t);
    }
  });

  test('at most five options', () {
    final few = [for (final t in ['bat', 'cat', 'hat', 'mat', 'rat', 'sat', 'fat']) Doc(id: t, tab: 'x', title: t, text: '', at: '')];
    final a = search(SearchIndex(few), 'zat');
    expect(a.mode, Found.suggest);
    expect(a.options, ['bat', 'cat', 'fat', 'hat', 'mat']);
  });

  test('10,000 records answer within 50 ms, also when the word must be guessed', () {
    const parts = ['ka', 'mo', 'ri', 'ta', 'shu', 'ven', 'lo', 'pra'];
    String part(int n) => parts[n % 8];
    String name(int n) => part(n) + part(n >> 3) + part(n >> 6) + part(n >> 9);
    final many = SearchIndex([
      for (var i = 0; i < 10000; i++)
        Doc(id: '$i', tab: 'money', title: i == 5000 ? 'Salary' : '${name(i)} ${name(i * 7)}', text: 'Spend Food note ${name(i * 13)}', at: '$i', amount: i * 100),
    ]);
    for (final q in ['salary', 'slry', 'food', 'sala', 'zzzzzz']) {
      final times = [
        for (var k = 0; k < 5; k++)
          () {
            final t = Stopwatch()..start();
            search(many, q);
            return t.elapsedMilliseconds;
          }()
      ]..sort();
      expect(times[2], lessThan(50), reason: q);
    }
    expect(search(many, 'slry').used, 'salary');
  });
}
