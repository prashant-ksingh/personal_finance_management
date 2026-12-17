import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/periods.dart';

void main() {
  // A Thursday.
  final now = DateTime(2026, 12, 17, 12);
  const today = '2026-12-17';
  Entry money(String kind, String day, int rupees, [String? category]) =>
      newEntry(area: 'personal', kind: kind, text: '$kind $day', now: now, id: '$kind$day', day: day, amount: rupees * 100, category: category, personId: kind == 'received' ? 'p' : null);
  final all = [
    money('spend', '2026-12-17', 50, 'food'),
    money('spend', '2026-12-14', 200, 'food'),
    money('spend', '2026-12-01', 30, 'transport'),
    money('spend', '2026-11-30', 9000, 'food'),
    money('received', '2026-11-28', 20000),
    money('spend', '2025-06-02', 70, 'food'),
    money('received', '2026-12-16', 100),
  ];

  test('the day, week, month and year around a day, and the ones beside it', () {
    final w = periodOf('week', '2026-12-20');
    expect((w.from, w.to, w.label), ('2026-12-14', '2026-12-20', '14 Dec – 20 Dec 2026'));
    final feb = periodOf('month', '2028-02-10');
    expect((feb.from, feb.to, feb.label), ('2028-02-01', '2028-02-29', 'February 2028'));
    Period back(String span, String day) => stepPeriod(periodOf(span, day), -1);
    expect([back('day', '2026-03-01').from, back('week', '2027-01-01').from, back('month', '2026-01-31').label, back('year', today).label], ['2026-02-28', '2026-12-21', 'December 2025', '2025']);
    expect([nowWords(periodOf('day', today), today), nowWords(periodOf('year', today), today), nowWords(back('month', today), today)], ['today', 'this year', null]);
    expect(respan(periodOf('year', today), 'day', today).from, today);
    expect(respan(periodOf('year', '2025-05-05'), 'month', today).label, 'January 2025');
  });

  test('income and expense, the columns, every period and the bars', () {
    Flow flow(String span, [String day = today]) => flowIn(all, periodOf(span, day));
    expect([flow('day'), flow('week'), flow('month', '2026-11-02')], [(income: 0, spent: 5000), (income: 10000, spent: 25000), (income: 2000000, spent: 900000)]);
    expect([leftWords((income: 500, spent: 200)), leftWords((income: 0, spent: 200))], ['₹3 left over', '₹2 more spent than came in']);
    expect(recentPeriods(periodOf('month', today), today).map((p) => p.from.substring(0, 7)), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(recentPeriods(periodOf('month', '2025-06-02'), today).last.from, '2025-06-01');
    expect([for (final (p, f) in everyPeriod(all, 'month')) (p.label, f.income, f.spent)], [('December 2026', 10000, 28000), ('November 2026', 2000000, 900000), ('June 2025', 0, 7000)]);
    expect(spendBars(all, periodOf('month', today), today), hasLength(17));
    expect(spendBars(all, periodOf('month', '2026-11-02'), today), hasLength(30));
    expect(spendBars(all, periodOf('week', today), today).map((b) => b.value), [20000, 0, 0, 5000]);
  });
}
