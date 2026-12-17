import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/private.dart';

import 'every_kind.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);
  Entry spend(String id, String area) => newEntry(area: area, kind: 'spend', text: id, now: now, id: id, amount: 100, category: 'food');

  test('personal is hidden, work and both stay; the newest version decides', () {
    final mine = spend('mine', 'personal'), moved = spend('moved', 'personal');
    final r = withoutPrivate([mine, spend('office', 'professional'), spend('home', 'both'), moved, moved.editMoney(now, area: 'professional')], []);
    expect((r.entries.map((e) => e.id).toList().join(','), r.hidden), ('office,home,moved,moved', 1));
  });

  test('of every kind of record, no people, health, food, habit, phone use or review is left', () {
    var n = 0;
    final made = oneOfEveryKind(now, () => 'k${n++}');
    final r = withoutPrivate(made.whereType<Entry>().toList(), made.whereType<Rec>().toList());
    final left = {for (final x in r.others) x.m['type']};
    for (final t in ['person', 'contact', 'health', 'healthTarget', 'habit', 'habitTick', 'portion', 'meal', 'grocery', 'mealPlan', 'planner', 'usage', 'usageLimit', 'review']) {
      expect(left.contains(t), isFalse, reason: t);
    }
    expect(left, contains('profile'));
    expect([for (final e in r.entries) e.area], isNot(contains('personal')));
    expect(r.hidden, greaterThan(10));
  });

  test('a reminder about a private thing keeps its time and does not say what it is', () {
    final at = DateTime(2026, 12, 17, 16);
    final all = [Alert(1, at, 'Now: 16:00', 'Dentist'), Alert(2, at, 'Now: 16:00', 'Client call', onTime: true)];
    final quiet = quietAlerts(all, [all[1]]);
    expect([for (final a in quiet) (a.id, a.at, a.title, a.body)], [(1, at, 'A private reminder', 'Open PRFC to see it.'), (2, at, 'Now: 16:00', 'Client call')]);
  });
}
