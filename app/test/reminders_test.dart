import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/day_alerts.dart';
import 'package:prfc_app/src/focus.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/pending.dart';

void main() {
  // A Thursday.
  final now = DateTime(2026, 12, 17, 9);

  test('morning, the evening before, the day itself, and Sunday; only those that are on', () {
    final loan = Pending.fresh(area: 'personal', side: 'mine', title: 'Rent share', amount: 500000, day: '2026-12-01', due: '2026-12-19', now: now, id: 'p');
    final task = newEntry(area: 'personal', kind: 'task', text: 'Pay the bill', now: now, id: 't', due: '2026-12-18');
    final dentist = newEntry(area: 'personal', kind: 'schedule', text: 'Dentist', now: now, id: 's', time: '16:30', day: '2026-12-18');
    List<Alert> all(Set<String> on) => dayAlerts(now: now, on: on, entries: [task, dentist], pending: [loan]);
    final due = all({'due'});
    expect([for (final a in due) (a.at, a.title, a.body)], [(DateTime(2026, 12, 18, 18), 'Due tomorrow', 'Rent share · ₹5,000'), (DateTime(2026, 12, 19, 10), 'Due today', 'Rent share · ₹5,000')]);
    final morning = all({'morning'});
    expect(morning, hasLength(6), reason: 'this morning has passed');
    expect((morning.first.title, morning.first.body), ('Today: 1 task, 1 at a set time', '16:30 Dentist · Pay the bill'));
    expect(morning[1].title, 'Today: 1 due');
    expect(morning.last.title, 'Good morning. Nothing is due today.');
    expect([for (final a in all({'sunday'})) a.at], [DateTime(2026, 12, 20, 18)]);
    expect(all({}), isEmpty);
    expect({for (final a in all(reminderKinds.keys.toSet())) a.id}.length, 6 + 2 + 1);
    expect((readReminders(null).length, readReminders('').length, readReminders('due,x').single), (3, 0, 'due'));
  });

  test('the focus clock: counts down, stops at nothing, and a broken one is refused', () {
    final Focus f = (taskId: 't', start: now, minutes: 25);
    expect((secondsLeft(f, now.add(const Duration(seconds: 30))), secondsLeft(f, now.add(const Duration(hours: 1)))), (1470, 0));
    expect((clockWords(1470), clockWords(5)), ('24:30', '0:05'));
    expect(readFocus(writeFocus(f)), f);
    for (final bad in [null, 'x', '{}', '{"taskId":"a","start":"soon","minutes":5}', '{"taskId":"a","start":"2026-12-17","minutes":0}', writeFocus(null)]) {
      expect(readFocus(bad), isNull);
    }
  });

  test('evenings in a row: tonight counts once held, a gap ends it', () {
    Review held(int day, [String status = 'done']) => Review(Review.fresh('evening', DateTime(2026, 12, day, 21), 'r$day').bump(now, {'status': status}));
    final night = DateTime(2026, 12, 17, 22);
    expect(reviewStreak([held(16), held(15), held(13)], night), 2);
    expect(reviewStreak([held(17), held(16), held(15)], night), 3);
    expect(reviewStreak([held(16, 'absent'), held(15)], night), 0);
  });
}
