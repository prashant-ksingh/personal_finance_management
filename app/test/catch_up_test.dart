import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/catch_up.dart';
import 'package:prfc_app/src/pending.dart';

void main() {
  test('what came from another device, and what time itself changed', () {
    final since = DateTime(2026, 12, 15, 21), opened = DateTime(2026, 12, 17, 9), now = DateTime(2026, 12, 17, 9, 5);
    final old = DateTime(2026, 12, 1), between = DateTime(2026, 12, 16, 12);
    Entry spend(String id, int amount, DateTime at) => newEntry(area: 'personal', kind: 'spend', text: id, now: at, id: id, amount: amount, category: 'food', necessary: true);
    Pending owe(String id, String due) => Pending.fresh(area: 'personal', side: 'mine', title: id, day: '2026-12-01', due: due, now: old, id: id);
    final entries = [spend('before', 40000, old), spend('dinner', 20000, between), newEntry(area: 'personal', kind: 'note', text: 'Just now', now: now, id: 'mine')];
    final limits = [Limit.fresh('food', 50000, old, 'l')];
    final others = [owe('drill', '2026-12-16'), owe('long', '2026-12-10')];
    expect([for (final n in catchUp(entries, limits, others, since: since, opened: opened, now: now)) n.key], ['limit-food', 'late-drill', 'doc-dinner']);
    expect(catchUp(entries, limits, others, since: now, opened: now, now: now), isEmpty);
  });
}
