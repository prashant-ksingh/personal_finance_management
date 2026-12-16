// Greetings that fit the hour (owner, 2026-12-17): the phone shows the same words as the website.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/greetings.dart';

void main() {
  String bandOf(DateTime t) => greetings.firstWhere((b) => b.lines.contains(greet(t, '').line)).band;

  test('the lists are word for word those of the website', () {
    final web = jsonDecode(File('../web/src/greetings-list.json').readAsStringSync());
    expect([
      for (final b in greetings) {'band': b.band, 'from': b.from, 'greetings': b.greetings, 'lines': b.lines},
    ], web);
  });

  test('half past midnight is late night, never morning; every band starts on its hour', () {
    for (var day = 10; day < 31; day++) {
      expect(greet(DateTime(2026, 12, day, 0, 30), 'Prashant').title.toLowerCase(), isNot(contains('morning')));
    }
    for (final (h, m, band) in [
      (0, 0, 'late night'), (4, 59, 'late night'), (5, 0, 'early morning'), (7, 59, 'early morning'),
      (8, 0, 'morning'), (11, 59, 'morning'), (12, 0, 'afternoon'), (16, 59, 'afternoon'),
      (17, 0, 'evening'), (20, 59, 'evening'), (21, 0, 'night'), (23, 59, 'night'),
    ]) {
      expect(bandOf(DateTime(2026, 12, 17, h, m)), band, reason: '$h:$m');
    }
  });

  test('the same all through a band; over two weeks every greeting, with the name and without', () {
    for (final b in greetings) {
      expect(greet(DateTime(2026, 12, 17, b.from, 59, 59), 'Prashant'), greet(DateTime(2026, 12, 17, b.from), 'Prashant'));
      final titles = {for (var i = 0; i < 14; i++) greet(DateTime(2026, 12, 10 + i, b.from), 'Prashant Singh').title};
      expect(titles.length, 14, reason: b.band);
      expect(titles.where((t) => t.contains(', Prashant')).length, 7);
      expect(titles.where((t) => t.contains('Singh')), isEmpty);
    }
  });

  test('no name saved: no gap and no loose comma', () {
    for (final b in greetings) {
      for (var i = 0; i < 14; i++) {
        expect(greet(DateTime(2026, 12, 10 + i, b.from), '  ').title, matches(RegExp(r"^[A-Z][A-Za-z', ]*[a-z]\??$")));
      }
    }
  });

  // The website's test (web/src/greetings.test.ts) has the same lines.
  test('the same choice as on the website', () {
    expect(greet(DateTime(2026, 12, 17, 1), 'Prashant'), (title: 'Hi night owl, Prashant', line: "Nothing on this board is worth more than a good night's sleep."));
  });
}
