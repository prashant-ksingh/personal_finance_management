// The weekly sit-down and the summary: the same cases as the website (web/src/weekly-cases.json).

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/inbox.dart';
import 'package:prfc_app/src/life.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/usage.dart';
import 'package:prfc_app/src/weekly.dart';

void main() {
  final cases = jsonDecode(File('../web/src/weekly-cases.json').readAsStringSync()) as Json;
  final now = DateTime.parse(cases['now'] as String);
  final raw = cases['data'] as Json;
  List<Json> of(String k) => (raw[k] as List).cast<Json>();
  Entry entry(Json v) => Entry.fromJson(v, v['id'] as String, v['version'] as int)!;
  final people = of('people').map(Person.new).toList();
  final data = WeeklyData(
    entries: of('entries').map(entry).toList(),
    limits: [for (final v in of('limits')) Limit.fromJson(v, v['id'] as String, 1)!],
    people: people,
    health: of('health').map(HealthLog.new).toList(),
    targets: currentTargets(of('healthTargets').map(HealthTarget.new)),
    meals: of('meals').map(Meal.new).toList(),
    habits: of('habits').map(Habit.new).toList(),
    ticks: of('ticks').map(HabitTick.new).toList(),
    usage: usageDays(of('usage').map(Usage.new)),
    usageLimits: activeLimits(of('usageLimits').map(UsageLimit.new)),
    inbox: inboxList(of('inbox').map(InboxItem.new)),
  );
  String text({String kind = 'week', Iterable<String> parts = weeklyParts, bool names = false}) => summaryText(data, kind: kind, parts: parts, names: names, now: now);

  for (final kind in spanKinds) {
    test('$kind: the same answers as the website', () {
      final s = sitdown(data, kind, now), want = (cases['want'] as Json)[kind] as Json;
      List<Object> row(Gauge g) => [g.label, g.percent, g.flag ?? '', g.text];
      expect(text(kind: kind).split('\n'), want['text']);
      expect([for (final x in s.stats) [x.title, x.value, x.sub]], want['stats']);
      expect(s.goals.map(row).toList(), want['goals']);
      expect(s.caps.map(row).toList(), want['caps']);
    });
  }

  test('no words of a record, and names only when asked for', () {
    for (final names in [true, false]) {
      for (final kind in spanKinds) {
        expect(text(kind: kind, names: names), isNot(matches(RegExp('secret|Instagram|cousin|friend'))));
      }
    }
    expect(text(), isNot(matches(RegExp('Ravi|Kumar|Meera', caseSensitive: false))));
    expect(text(names: true), allOf(contains('Given to Ravi Kumar: ₹12,000.'), contains('Calls with Ravi')));
    expect(nameHider(people)('ravi kumar, RAVI and Meera; not Ravinder'), 'Person A, Person A and Person B; not Ravinder');
  });

  test('only the parts that are ticked; an empty board says so', () {
    expect(text(parts: ['tasks']), 'This week: Mon 14 Dec to Thu 17 Dec 2026, 4 days of 7 so far\n\nTasks\n- Done: 1.\n- Open now: 3, 2 past their day.\n');
    final s = sitdown(const WeeklyData(), 'week', now);
    expect([...s.goals, ...s.caps], isEmpty);
    expect(s.lines, {'money': ['Nothing spent.', 'No monthly budget is set.'], 'food': ['No meals written down.'], 'health': ['Nothing written down.'], 'screen': ['Nothing counted.'], 'tasks': ['Done: 0.', 'Open now: 0.'], 'inbox': ['Came in: 0.', 'Nothing is waiting.']});
  });

  test('spans: one day, a year change, a short month', () {
    DateTime on(String day) => DateTime.parse('${day}T09:00:00');
    expect(spanWords(spanOf('week', on('2026-12-14'))), 'Mon 14 Dec 2026');
    expect(spanOf('lastWeek', on('2027-01-03')), (kind: 'lastWeek', from: '2026-12-21', to: '2026-12-27', days: 7, full: 7));
    expect(spanOf('week', on('2027-01-03')), (kind: 'week', from: '2026-12-28', to: '2027-01-03', days: 7, full: 7));
    expect(spanOf('month', on('2027-02-10')), (kind: 'month', from: '2027-02-01', to: '2027-02-10', days: 10, full: 28));
  });

  test('a task done, opened again and done again counts on the last day it was done', () {
    Entry t(int version, String status, String day) => entry({'id': 't', 'version': version, 'created': '${day}T10:00:00', 'day': '2026-12-01', 'area': 'both', 'kind': 'task', 'text': 'x', 'status': status});
    final all = [t(1, 'done', '2026-12-08'), t(2, 'todo', '2026-12-09'), t(3, 'done', '2026-12-15')];
    String done(List<Entry> e, String kind) => sitdown(WeeklyData(entries: e), kind, now).lines['tasks']!.first;
    expect([done(all, 'week'), done(all, 'lastWeek'), done(all.sublist(0, 2), 'lastWeek')], ['Done: 1.', 'Done: 0.', 'Done: 0.']);
  });
}
