// What Health Connect says → one number a day; and typed and counted numbers never added up.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/phone_health.dart';

void main() {
  final now = DateTime(2026, 12, 17, 10);
  var n = 0;
  String id() => 'id-${++n}';
  DateTime t(int day, int h, [int m = 0]) => DateTime(2026, 12, day, h, m);

  test('typed and phone numbers for one day: the same answers as the website', () {
    for (final c in ((jsonDecode(File('../web/src/counting-cases.json').readAsStringSync()) as Json)['cases'] as List).cast<Json>()) {
      final logs = [for (final l in (c['logs'] as List).cast<List>()) HealthLog.fresh(kind: l[0] as String, day: l[1] as String, value: l[2] as num, note: '', fromPhone: l.length > 3, now: now, id: id())];
      final w = weekSummary(logs, now);
      expect((w.steps, w.sleepAverage), (c['steps'], (c['sleep'] as num?)?.toDouble()), reason: '${c['name']}');
      expect(w.daily.reduce((a, b) => a + b), c['steps'], reason: '${c['name']}: the bars');
    }
  });

  test('a night belongs to the day of waking; two apps on one night are not added up, a nap is', () {
    expect(
      nights([(from: t(15, 23), until: t(16, 6, 30)), (from: t(15, 23, 20), until: t(16, 7)), (from: t(16, 14), until: t(16, 14, 40)), (from: t(16, 22), until: t(16, 22)), (from: t(16, 23, 30), until: t(17, 6, 5))]),
      {'2026-12-16': 8.75, '2026-12-17': 6.5},
    );
  });

  test('finished days only, once each, never again after one is taken back; impossible numbers are left out', () {
    final gone = HealthLog.fresh(kind: 'walk', day: '2026-12-14', value: 10, note: '', fromPhone: true, now: now, id: 'g');
    final typed = HealthLog.fresh(kind: 'walk', day: '2026-12-16', value: 10, note: '', now: now, id: 't');
    final read = (
      steps: [(day: '2026-12-09', count: 5), (day: '2026-12-14', count: 900), (day: '2026-12-15', count: 0), (day: '2026-12-16', count: 8123), (day: '2026-12-17', count: 400)],
      sleep: [(from: t(16, 0), until: t(16, 0, 10)), (from: t(14, 23), until: t(15, 6))],
      heart: [(day: '2026-12-16', average: 71, low: 52, high: 128), (day: '2026-12-15', average: 5, low: 5, high: 5)],
    );
    final logs = healthLogsFrom(read, [gone, gone.takenBack(now), typed], first: '2026-12-10', now: now, id: id);
    expect([for (final l in logs) '${l.kind} ${l.day} ${l.value} ${l.note}'.trim()], ['walk 2026-12-16 8123', 'sleep 2026-12-15 7', 'heart 2026-12-16 71 52 to 128']);
    expect(logs.every((l) => l.fromPhone && HealthLog.valid(jsonDecode(jsonEncode(l.m)) as Json, 1)), isTrue);
    expect(healthLogsFrom(read, [gone, ...logs], first: '2026-12-10', now: now, id: id), isEmpty);
    expect(HealthLog.valid({...logs.first.m, 'from': 'watch'}, 1), isFalse);
  });
}
