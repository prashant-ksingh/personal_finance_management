import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/ui/chart.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);
  Entry spend(String id, String day, int amount, {String category = 'food', bool? needed}) => newEntry(area: 'personal', kind: 'spend', text: id, now: now, id: id, day: day, amount: amount, category: category, necessary: needed);
  final all = [spend('Lunch', '2026-12-16', 25000), spend('Dinner', '2026-12-16', 60000, needed: false), spend('Bus', '2026-12-10', 4000, category: 'transport'), spend('Old', '2026-11-30', 999)];

  test('behind a day: its spends, the largest first; behind a category: only its own', () {
    expect([for (final r in spendsBehind(all, '2026-12-16')) (r.title, r.sub, r.value)], [('Dinner', '16 Dec · Food · not needed', '₹600'), ('Lunch', '16 Dec · Food', '₹250')]);
    expect([for (final r in spendsBehind(all, '2026-12', category: 'transport')) r.title], ['Bus']);
  });

  test('a bar for every day up to today, adding up to what is behind them', () {
    final bars = spendByDay(all, now);
    expect((bars.length, bars.first.key, bars.last.key), (17, '2026-12-01', '2026-12-17'));
    expect(bars.fold<int>(0, (s, b) => s + b.value), 89000);
    expect(bars[15].text, '16 Dec: ₹850');
  });
}
