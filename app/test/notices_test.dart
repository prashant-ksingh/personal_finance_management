import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/later.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/notices.dart';
import 'package:prfc_app/src/pending.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);

  test('later: gone until that day, back on it, and old days are dropped', () {
    final l = putOff({'old': '2026-12-01'}, 'a', 3, now);
    expect(l, {'a': '2026-12-20'});
    expect((isLater(l, 'a', now), isLater(l, 'a', DateTime(2026, 12, 20))), (true, false));
    expect(putOff(l, 'a', 0, now), isEmpty);
    expect(putOff({}, 'a', 1, DateTime(2026, 12, 31, 23)), {'a': '2027-01-01'});
    for (final bad in [null, '', 'x', '[]', 'null', '{"a":5}', '{"a":"soon"}']) {
      expect(readLater(bad), isEmpty);
    }
  });

  test('everything waiting: missed, late, behind, then people and what is close', () {
    final past = DateTime(2026, 12, 14, 12);
    final missed = Review.fresh('evening', past, 'r');
    final ravi = Person.fresh(name: 'Ravi', relation: 'Cousin', now: DateTime(2026, 12, 1), id: 'ravi', keepInTouchDays: 7);
    Pending owed(String id, String due) => Pending.fresh(area: 'personal', side: 'theirs', title: id, amount: 100000, day: '2026-12-01', due: due, now: now, id: id);
    final slow = newProject(name: 'Garden', area: 'personal', start: '2026-12-01', due: '2026-12-30', now: now, id: 'p');
    final rows = notices(now: now, reviews: [missed], people: [ravi], pending: [owed('close', '2026-12-19'), owed('late', '2026-12-10')], projects: [slow]);
    expect([for (final r in rows) r.key], ['missed-r', 'late', 'project-p', 'person-ravi', 'close']);
    expect(notices(now: now), isEmpty);
    expect(notices(now: DateTime(2026, 12, 17, 22)).single.key, 'evening');
  });
}
