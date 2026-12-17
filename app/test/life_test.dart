// Habits, food, portions, groceries and the planner: the same cases and foods as the website
// (web/src/life.test.ts, habit-cases.json, foods.json).

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/life.dart';
import 'package:prfc_app/src/model.dart';

void main() {
  final now = DateTime(2026, 12, 17, 10);
  DateTime later(int min) => now.add(Duration(minutes: min));
  var n = 0;
  String id() => 'id-${++n}';
  Object web(String file) => jsonDecode(File('../web/src/$file').readAsStringSync()) as Object;
  Matcher says(String words) => throwsA(isA<ArgumentError>().having((e) => '${e.message}', 'message', contains(words)));
  Habit habit(String name, {String when = 'any', String? part}) => Habit.fresh(name: name, mode: 'daily', when: when, start: '2026-12-17', area: 'personal', part: part, now: now, id: 'h-$name');

  test('habits: the same answers as the website', () {
    final cases = ((web('habit-cases.json') as Map)['cases'] as List).cast<Map<String, Object?>>();
    expect(cases.length, greaterThan(10));
    for (final c in cases) {
      final h = Habit.fresh(name: 'x', mode: c['mode'] as String, start: c['start'] as String, days: c['days'] as int?, area: 'personal', now: now, id: 'h');
      var i = 0;
      final ticks = [for (final t in (c['ticks'] as List).cast<List<Object?>>()) HabitTick.fresh('h', t[0] as String, t[1] as bool, later(i++), id())];
      final s = habitState(h, ticks, c['today'] as String);
      final got = {'doneToday': s.doneToday, 'run': s.run, 'best': s.best, 'level': s.level, 'day': s.day, 'count': s.count, 'state': s.state, 'next': s.next};
      for (final k in got.keys) {
        if (c.containsKey(k)) expect(got[k], c[k], reason: '${c['name']}: $k');
      }
    }
  });

  test('habits: checked before they are kept', () {
    expect(() => habit(' '), says('Name it first.'));
    expect(() => Habit.fresh(name: 'x', mode: 'challenge', start: '2026-12-17', days: 5, area: 'personal', now: now, id: 'h'), says('7, 14, 21 or 30'));
    final h = habit('Walk', part: 'Gym log');
    expect(h.named(now, name: 'Walk more', when: 'night', part: null).m, isNot(contains('part')));
    expect(decodeLife({...h.m, 'mode': 'weekly'}, 1), isNull);
    expect(decodeLife({...h.m, 'days': 7}, 1), isNull, reason: 'only a challenge has a length');
  });

  test('the foods, units, goals and ideas are the website\'s', () {
    expect([for (final f in foods) {'name': f.name, 'amount': f.amount, 'unit': f.unit, 'protein': f.protein, 'kcal': f.kcal}], web('foods.json'));
    final ts = File('../web/src/life.ts').readAsStringSync();
    expect(ts, contains("PLANNER_ID = '$plannerId'"));
    expect(ts, contains('WATER_GOAL_ML = $waterGoalMl'));
    expect(ts, contains('PROTEIN_GOAL_G = $proteinGoalG'));
    for (final i in habitIdeas) {
      expect(ts, contains("name: '${i.name}', mode: '${i.mode}'"));
    }
    for (final l in [...plannerLabel.values, ...habitModeLabel.values, ...habitWhenLabel.values]) {
      expect(ts, contains("'$l'"));
    }
  });

  test('water: ml and litres, the goal, and one taken back', () {
    HealthLog drink(num ml) => HealthLog.fresh(kind: 'water', day: '2026-12-17', value: ml, note: '', now: now, id: id());
    final a = drink(750), b = drink(500);
    expect(waterToday([a, b], {}, '2026-12-17'), (ml: 1250, goal: 2000));
    expect(waterToday([a, b, b.takenBack(now)], {'waterMl': 3000}, '2026-12-17'), (ml: 750, goal: 3000));
    expect([litres(0), litres(750), litres(1000), litres(1250), litres(2505)], ['0 ml', '750 ml', '1 L', '1.25 L', '2.51 L']);
    expect(() => drink(0), throwsArgumentError);
    expect(decodeOther({...a.m, 'removed': true}, a.id, 1), isNull);
  });

  test('my portions: exact amounts, hide, order; renaming never changes an old entry', () {
    final bottle = Portion.fresh(use: 'water', name: ' Green tin bottle ', amount: 750, unit: 'ml', now: now, id: 'p1');
    final mug = Portion.fresh(use: 'water', name: 'Mug', amount: 300, unit: 'ml', now: later(1), id: 'p2');
    final drunk = HealthLog.fresh(kind: 'water', day: '2026-12-17', value: bottle.amount, note: bottle.name, now: now, id: id());
    final bigger = bottle.changed(now, {'name': 'Steel bottle', 'amount': 900});
    expect(drunk.value, 750);
    expect([for (final p in portionsFor([mug, bottle, bigger], 'water')) '${p.name} ${p.amount}'], ['Steel bottle 900', 'Mug 300']);
    expect([for (final p in portionsFor([mug, bigger, bigger.changed(now, {'order': 2e13})], 'water')) p.id], ['p2', 'p1']);
    expect([for (final p in portionsFor([mug.changed(now, {'hidden': true}), bottle], 'water')) p.id], ['p1']);
    expect(portionsFor([mug], 'food'), isEmpty);
    expect(() => Portion.fresh(use: 'water', name: 'x', amount: null, unit: 'ml', now: now, id: 'p'), says('How much is it?'));
    expect(() => Portion.fresh(use: 'water', name: 'x', amount: 5, unit: 'g', now: now, id: 'p'), says('ml'));
  });

  test('food: another amount, the day\'s sum, taken off', () {
    final egg = scaled(1, 6, 70, 3);
    expect((egg.amount, egg.protein, egg.kcal), (3, 18, 210));
    expect(scaled(150, 9, 150, 100).protein, 6);
    Meal eat(String meal, num? protein) => Meal.fresh(day: '2026-12-17', meal: meal, text: 'x', place: 'home', area: 'personal', protein: protein, now: now, id: id());
    final dinner = eat('dinner', 20.2), breakfast = eat('breakfast', 10.1), other = eat('lunch', null);
    final f = foodOn([dinner, breakfast, other], {}, '2026-12-17');
    expect((f.protein, f.kcal, f.goal), (30.3, 0, 60));
    expect([for (final m in f.meals) m.meal], ['breakfast', 'lunch', 'dinner']);
    expect(foodOn([dinner, dinner.changed(now, {'removed': true})], {'proteinG': 80}, '2026-12-17'), isA<({List<Meal> meals, num protein, num kcal, num goal})>().having((x) => (x.meals.length, x.goal), 'empty', (0, 80)));
    expect(() => eat('lunch', -1), says('Check the amounts'));
    expect(() => Meal.fresh(day: '2026-12-17', meal: 'lunch', text: ' ', place: 'home', area: 'personal', now: now, id: 'x'), says('Write what you ate.'));
    expect([mealNow(DateTime(2026, 1, 1, 8)), mealNow(DateTime(2026, 1, 1, 13)), mealNow(DateTime(2026, 1, 1, 17)), mealNow(DateTime(2026, 1, 1, 2))], ['breakfast', 'lunch', 'snack', 'dinner']);
    expect([measure(1, 'pieces'), measure(2, 'pieces'), measure(150, 'g')], ['1 piece', '2 pieces', '150 g']);
  });

  test('groceries: to buy first; the week: the last words count', () {
    final milk = Grocery.fresh('Milk', '2 L', now, 'g1'), rice = Grocery.fresh('Rice', '', now, 'g2');
    expect([for (final g in groceryList([milk, rice, milk.withGot(true, now)])) g.text], ['Rice', 'Milk']);
    expect(groceryList([milk, milk.takenOff(now)]), isEmpty);
    final plans = [MealPlan.fresh('2026-12-18', 'dinner', 'Dal', now, id()), MealPlan.fresh('2026-12-18', 'dinner', 'Khichdi', later(1), id())];
    expect(planFor(plans, '2026-12-18', 'dinner'), 'Khichdi');
    expect(planFor(plans, '2026-12-18', 'lunch'), '');
  });

  test('the planner: no setup, own parts, and no habit is ever lost', () {
    expect(currentPlanner([]), same(Planner.basic));
    final p = Planner.basic.changed(now, off: ['groceries', 'study'], own: [' Gym log ']);
    expect([p.version, p.off, p.own], [1, ['study', 'groceries'], ['Gym log']]);
    expect(decodeOther(p.m, plannerId, 1), isNotNull);
    expect(decodeOther({...p.m, 'off': ['money']}, plannerId, 1), isNull);
    expect(() => p.changed(now, off: [], own: ['Gym', 'gym']), says('there already'));
    expect(() => p.changed(now, off: [], own: ['study AND reading']), says('there already'));
    expect(() => p.changed(now, off: [], own: [for (var i = 0; i < 11; i++) 'P$i']), says('Up to 10'));
    final habits = [habit('Bed', when: 'morning'), habit('Walk'), habit('Squats', part: 'Gym log'), habit('Maths', part: 'Study and reading')];
    List<String> names(Planner x) => [for (final g in habitGroups(habits, x)) '${g.title}: ${g.habits.map((h) => h.name).join(', ')}'];
    expect(names(Planner.basic), ['Morning routine: Bed', 'Any time: Walk, Squats, Maths', 'Night routine: ']);
    expect(names(p.changed(now, off: ['routines'], own: ['Gym log'])), ['Any time: Bed, Walk', 'Study and reading: Maths', 'Gym log: Squats']);
  });

  test('the website\'s records open here', () {
    // A record as the website writes it: whole numbers have no point.
    final v = jsonDecode('{"type":"meal","id":"m","version":1,"created":"2026-12-17T07:30:00.000Z","day":"2026-12-17","meal":"lunch","text":"Thali","place":"outside","area":"both","amount":400,"unit":"g","protein":18.5,"spendId":"e","photoId":"f"}') as Json;
    expect(decode(utf8.encode(jsonEncode(v)), 'm', 1), isA<OtherRecord>().having((r) => (r.rec as Meal).protein, 'protein', 18.5));
  });
}
