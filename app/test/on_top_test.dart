import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/on_top.dart';
import 'package:prfc_app/src/pending.dart';
import 'package:prfc_app/src/tasks.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);
  final ravi = Person.fresh(name: 'Ravi', relation: 'Cousin', now: now, id: 'ravi').update(now, monthlyLimit: 200000);
  Pending owes(String id, String? due, {String? who = 'ravi'}) => Pending.fresh(area: 'personal', side: 'theirs', title: 'Rent help', amount: 1500000, personId: who, day: '2026-12-01', due: due, now: now, id: id);
  Entry entry(String id, String kind, {int? amount, String? category, String? due, String? personId}) => newEntry(area: 'personal', kind: kind, text: id, now: now, id: id, amount: amount, category: category, due: due, personId: personId);
  List<String> keys(List<TopRow> r) => [for (final x in r) x.key];

  test('a return is late, due today or close; later and settled ones are not shown', () {
    final rows = onTop('pending', now: now, people: [ravi], pending: [owes('far', '2026-12-21'), owes('close', '2026-12-20'), owes('day', '2026-12-17'), owes('late', '2026-12-15').paidBack(500000, now), owes('none', null), owes('gone', '2026-12-01').withStatus('dropped', now)]);
    expect([for (final r in rows) (r.key, r.sub, r.bad)], [
      ('late', 'Owed to me · was due 15 Dec, passed', true),
      ('day', 'Owed to me · due today', false),
      ('close', 'Owed to me · due 20 Dec, close', false),
    ]);
    expect(rows.first.title, 'Ravi · Rent help · ₹10,000');
  });

  test('Finance: the budget and limits that are crossed, then money only', () {
    final entries = [newBudget(100000, now, 'b'), entry('s', 'spend', amount: 150000, category: 'food')];
    final promise = Pending.fresh(area: 'personal', side: 'mine', title: 'Call', day: '2026-12-01', due: '2026-12-10', now: now, id: 'promise');
    expect(keys(onTop('money', now: now, entries: entries, limits: [Limit.fresh('food', 140000, now, 'l')], pending: [promise, owes('loan', '2026-12-15')])), ['budget', 'limit-food', 'loan']);
    expect(keys(onTop('money', now: now, entries: entries, limits: [Limit.fresh('food', 150000, now, 'l')])), ['budget']);
  });

  test('People: late money and the limit, opening the person', () {
    final rows = onTop('people', now: now, people: [ravi], entries: [entry('s', 'spend', amount: 250000, category: 'family', personId: 'ravi')], pending: [owes('loan', '2026-12-15'), owes('who', '2026-12-15', who: null)]);
    expect([for (final r in rows) (r.title, r.card)], [('Ravi · Rent help · ₹15,000', 'ravi'), ('Ravi: over the limit by ₹500', 'ravi')]);
  });

  test('Tasks: late and still open', () {
    final done = updateTask(entry('done', 'task', due: '2026-12-10'), now, status: 'done');
    expect(keys(onTop('tasks', now: now, entries: [entry('b', 'task', due: '2026-12-16'), entry('a', 'task', due: '2026-12-10'), entry('today', 'task', due: '2026-12-17'), done])), ['a', 'b']);
  });

  test('Projects: blocked or close; behind is said elsewhere', () {
    Project p(String id, String due) => newProject(name: id, area: 'both', start: '2026-12-01', due: due, now: now, id: id);
    expect(keys(onTop('projects', now: now, projects: [p('past', '2026-12-10'), p('near', '2026-12-19'), p('stuck', '2027-02-01').withStatus('blocked', now, blockedBy: 'No permit'), p('over', '2026-12-18').withStatus('done', now)])), ['near', 'stuck']);
  });

  test('Decisions: marked for review, then those binding within a day', () {
    Decision d(String id, int hoursAgo, int cool) => Decision.fresh(area: 'both', title: id, reason: '', coolingHours: cool, now: now.subtract(Duration(hours: hoursAgo)), id: id);
    final rows = onTop('decisions', now: now, decisions: [d('soon', 10, 24), d('later', 10, 48), d('locked', 30, 24), d('look', 30, 24).marked(true, now)]);
    expect([for (final r in rows) (r.key, r.sub)], [('look', 'Marked for the evening review'), ('soon', 'Cooling: binds in 14 h')]);
  });

  test('Today and the week: the person when there is one, then decisions and projects', () {
    final look = Decision.fresh(area: 'both', title: 'look', reason: '', coolingHours: 24, now: now.subtract(const Duration(hours: 30)), id: 'look').marked(true, now);
    final rows = onTop('home', now: now, people: [ravi], pending: [owes('loan', '2026-12-15'), owes('who', '2026-12-16', who: null)], decisions: [look]);
    expect([for (final r in rows) (r.tab, r.card)], [('people', 'ravi'), ('pending', 'who'), ('decisions', 'look')]);
  });

  test('nothing to say on an empty board', () {
    for (final t in ['money', 'pending', 'people', 'tasks', 'projects', 'decisions', 'home']) {
      expect(onTop(t, now: now), isEmpty);
    }
  });
}
