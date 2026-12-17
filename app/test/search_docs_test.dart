import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/search.dart';
import 'package:prfc_app/src/search_docs.dart';
import 'package:prfc_app/src/tasks.dart';

import 'every_kind.dart';

void main() {
  final now = DateTime(2026, 12, 17, 20);
  var n = 0;
  String id() => 'id-${++n}';
  List<BoardDoc> docs(List<Object> rs) => searchDocs(rs.whereType<Entry>(), rs.whereType<Limit>(), rs.whereType<Rec>(), now);
  List<String> titles(List<Object> rs, String q, [String? tab]) => [for (final d in search(SearchIndex(docs(rs)), q, tab: tab).hits) d.title];
  Entry entry(String kind, String text, {int? amount, String? category, String? personId, String? overReason, String? label, String? priority, DateTime? at}) =>
      newEntry(area: 'both', kind: kind, text: text, now: at ?? now, id: id(), amount: amount, category: category, personId: personId, overReason: overReason, label: label, priority: priority);

  test('every kind of record can be found, each on its own tab', () {
    final all = docs(oneOfEveryKind(now, id));
    expect([for (final d in all) '${d.tab}: ${d.type}: ${d.title}']..sort(), [
      'decisions: Decision: No phone at meals',
      'decisions: Decision: Savings first',
      'decisions: Point: Weekends too?',
      'health: Food: Roti and paneer',
      'health: Grocery: Eggs',
      'health: Habit: Stretch well',
      'health: Health: Heart rate 71 beats a minute',
      'health: Health: Mood 4 of 5',
      'health: Health: Weight 78.4 kg',
      'health: Meal plan: Rajma',
      'health: Screen-time limit: Social media',
      'health: Target: Steps a day: 8,000',
      'health: Target: Water a day (ml): 2,500',
      'home: Note: A thought',
      'home: Schedule: Dentist',
      'home: Sticky: Gas cylinder: book on Monday',
      'inbox: Inbox: Balcony reel',
      'money: Budget: Monthly budget',
      'money: Got money: Got back',
      'money: Limit: Food limit',
      'money: Spend: Chai',
      'pending: I owe: Gift share',
      'pending: Promised to me: Signed copy',
      'people: Contact: Met with Anita',
      'people: Person: Anita',
      'projects: Project: Balcony garden',
      'reviews: Review: Evening review',
      'tasks: Task: Call the bank',
      'tasks: Task: Sort the papers',
    ]);
    expect(all.any((d) => '${d.title} ${d.text}'.contains('Prashant')), isFalse, reason: 'the profile is not in the search');
  });

  test('only the newest version counts', () {
    final task = entry('task', 'Old words');
    final later = updateTask(task, now, text: 'Fresh words', status: 'done');
    expect(titles([task, later], 'old'), isEmpty);
    expect(titles([later, task], 'fresh done'), ['Fresh words']);
    final early = DateTime(2026, 12, 1, 10);
    expect(docs([Limit.fresh('food', 100, early, id()), Limit.fresh('food', 900, now, id())]).map((d) => d.amount), [900]);
  });

  test('what is written around a record finds it: person, reason, category, label, amount', () {
    final ravi = Person.fresh(name: 'Ravi', relation: 'Cousin', now: now, id: id(), notes: 'Owes for the fridge');
    final d = Decision.fresh(area: 'both', title: 'No lending', reason: 'Savings goal', coolingHours: 24, now: now, id: id(), personId: ravi.id);
    final all = <Object>[
      ravi,
      entry('spend', 'Petrol', amount: 1250000, category: 'transport', overReason: 'Highway', personId: ravi.id),
      entry('task', 'Send papers', label: 'Bank', priority: 'urgent'),
      d,
      Point.fresh(d.id, 'He asked again', now, id()),
      Contact.fresh(personId: ravi.id, day: '2026-12-16', how: 'met', note: 'Tea at home', now: now, id: id()),
    ];
    expect(titles(all, 'ravi', 'money'), ['Petrol']);
    expect(titles(all, 'highway'), ['Petrol']);
    expect(titles(all, '12500'), ['Petrol']);
    expect(titles(all, '12.5k'), ['Petrol']);
    expect(titles(all, 'urgent bank'), ['Send papers']);
    expect(titles(all, 'fridge'), ['Ravi']);
    expect(titles(all, 'tea'), ['Met with Ravi']);
    expect(titles(all, 'lending'), ['No lending', 'He asked again']);
  });

  test('newest first, also within one day; dates are shown but not searched', () {
    final all = [for (final h in [9, 18, 12]) entry('note', 'Tea at $h', at: DateTime(2026, 12, 17, h))];
    expect(titles(all, 'tea'), ['Tea at 18', 'Tea at 12', 'Tea at 9']);
    expect(titles(all, 'dec'), isEmpty);
    expect(docs(all).first.when, '17 Dec 2026');
  });

  test('a person who is gone leaves no "null" behind', () {
    final all = docs([entry('received', 'Back', amount: 100, personId: 'nobody'), Contact.fresh(personId: 'nobody', day: '2026-12-16', how: 'call', note: '', now: now, id: id()), Point.fresh('nothing', 'Alone', now, id())]);
    expect(all.map((d) => d.title), ['Back', 'Call', 'Alone']);
    expect(all.expand((d) => d.rows).any((r) => r.value.contains('null')), isFalse);
  });
}
