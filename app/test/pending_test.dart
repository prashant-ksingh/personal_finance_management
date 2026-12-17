import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/pending.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);
  final loan = Pending.fresh(area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: 'ravi', day: '2026-12-01', due: '2026-12-15', now: now, id: 'loan');
  final gift = Pending.fresh(area: 'personal', side: 'mine', title: 'Gift share', amount: 200000, day: '2026-12-10', due: '2026-12-21', now: now, id: 'gift');
  final plan = Pending.fresh(area: 'both', side: 'mine', title: 'Send the plan', day: '2026-12-16', now: now, id: 'plan');

  test('parts are paid until nothing is left, and never more', () {
    final a = loan.paidBack(500000, now);
    expect((a.left, a.status, a.version), (1000000, 'open', 2));
    expect(() => a.paidBack(1000001, now), throwsArgumentError);
    expect(() => a.paidBack(0, now), throwsArgumentError);
    expect(a.paidBack(1000000, now).status, 'done');
    expect(() => plan.paidBack(100, now), throwsArgumentError);
    expect(() => a.edited(now, area: 'personal', side: 'theirs', title: 'Rent help', day: '2026-12-01', amount: 400000), throwsArgumentError);
  });

  test('late first, then the soonest, then no date; totals count what is left', () {
    expect(openPending([plan, gift, loan]).map((p) => p.id), ['loan', 'gift', 'plan']);
    expect([loan, gift, plan].map((p) => p.lateOn('2026-12-17')), [true, false, false]);
    expect(loan.lateOn('2026-12-15'), isFalse);
    expect(owed([loan, loan.paidBack(500000, now), gift]), (mine: 200000, theirs: 1000000));
    expect(closedPending([loan, loan.withStatus('dropped', now)]), hasLength(1));
  });

  test('an edit clears what was emptied', () {
    final e = gift.edited(now, area: 'both', side: 'mine', title: 'Gift', day: '2026-12-10', amount: 200000, due: '');
    expect(e.m.containsKey('due'), isFalse);
    expect(Pending.valid(e.m), isTrue);
  });

  test('the Finance entry: what I pay is a spend, what I get names the person', () {
    final spend = gift.paymentEntry(100, 'upi', now, 'x')!;
    expect((spend.kind, spend.amount, spend.method), ('spend', 100, 'upi'));
    expect(loan.paymentEntry(100, null, now, 'y')!.personId, 'ravi');
    final nobody = Pending.fresh(area: 'personal', side: 'theirs', title: 'x', amount: 100, day: '2026-12-01', now: now, id: 'n');
    expect(nobody.paymentEntry(100, null, now, 'z'), isNull);
  });

  test('the reader refuses broken records', () {
    expect(Pending.valid(loan.m), isTrue);
    for (final bad in <Map<String, Object?>>[{'side': 'x'}, {'title': ' '}, {'amount': -1}, {'amount': 1.5}, {'paid': 1500001}, {'day': 'today'}, {'due': 'soon'}, {'method': 'gold'}, {'status': 'late'}, {'area': 'x'}, {'notes': 5}]) {
      expect(Pending.valid({...loan.m, ...bad}), isFalse, reason: '$bad');
    }
    expect(Pending.valid({...plan.m, 'paid': 5}), isFalse);
  });

  test('the words to ask with, the same as on the website', () {
    expect(askWords(loan.paidBack(500000, now), 'Ravi'), 'Hi Ravi, a reminder about ₹10,000 (Rent help), due 15 Dec. When can you do it?');
    expect(askWords(plan, 'Anita'), 'Hi Anita, a reminder about "Send the plan". When can you do it?');
  });

  test('what today can cost, the same as on the website', () {
    final t = DateTime(2026, 12, 15);
    expect([leftToday(1700000, t), leftToday(1701699, t), leftToday(-5, t)], [100000, 100000, 0]);
  });

  test('personal tasks only', () {
    final tasks = [for (final a in areas) newEntry(area: a, kind: 'task', text: a, now: now, id: a)];
    expect(pendingTasks(tasks).map((e) => e.area).toSet(), {'personal', 'both'});
  });
}
