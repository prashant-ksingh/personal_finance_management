import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/numbers.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);
  var i = 0;
  Entry spend(int amount, String day) => newEntry(area: 'personal', kind: 'spend', text: 'x', now: now, id: 'e${i++}', day: day, amount: amount, category: 'food');

  test('every page that has numbers has four, also on an empty board', () {
    for (final tab in ['home', 'money', 'tasks', 'projects', 'people', 'health', 'reports']) {
      expect(numbersFor(tab, now: now), hasLength(4), reason: tab);
    }
    expect(numbersFor('bylaws', now: now), isEmpty);
  });

  test('spent against the same days last month: later days do not count', () {
    final all = [spend(5000, '2026-12-17'), spend(10000, '2026-11-17'), spend(99900, '2026-11-18')];
    expect(againstLastMonth(all, now), (words: '50% less than by this day last month', more: false));
    final n = numbersFor('money', now: now, latest: all).first;
    expect((n.label, n.value, n.tone), ('Spent this month', 5000, 'good'));
  });

  test('January looks back at December of the year before', () {
    expect(againstLastMonth([spend(200, '2026-12-03'), spend(400, '2027-01-03')], DateTime(2027, 1, 5))!.words, '100% more than by this day last month');
  });

  test('health against its targets; sleep that was never logged says nothing', () {
    final rows = numbersFor('health', now: now, targets: {'stepsPerDay': 8000, 'sleepHours': 7.5});
    expect((rows[0].value, rows[0].note, rows[0].tone), (0, 'target 8,000', 'bad'));
    expect((rows[2].value, rows[2].note, rows[2].tone), (null, 'target 7.5 h', null));
  });

  test('words', () {
    expect([numWords('rupees', 150000), numWords('hours', 6.24), numWords('percent', 70), numWords('number', 1234567)], ['₹1,500', '6.2 h', '70%', '12,34,567']);
  });
}
