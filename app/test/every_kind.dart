// One of every record the phone can save, made by the real factories (tests only).

import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/inbox.dart';
import 'package:prfc_app/src/life.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/pending.dart';
import 'package:prfc_app/src/labels.dart';
import 'package:prfc_app/src/stickies.dart';
import 'package:prfc_app/src/tasks.dart';
import 'package:prfc_app/src/usage.dart';

/// [Entry], [Limit] and [Rec] objects, as AppState.save takes them.
List<Object> oneOfEveryKind(DateTime now, String Function() id) {
  final task = newEntry(area: 'professional', kind: 'task', text: 'Call the bank', now: now, id: id());
  final person = Person.fresh(name: 'Anita', relation: 'Friend', now: now, id: id(), keepInTouchDays: 30);
  final settled = Decision.fresh(area: 'both', title: 'Savings first', reason: '', coolingHours: 24, now: now.subtract(const Duration(days: 3)), id: id());
  final decision = Decision.fresh(area: 'both', title: 'No phone at dinner', reason: 'Family time', coolingHours: 24, now: now, id: id());
  final project = newProject(name: 'Balcony garden', area: 'personal', start: '2026-12-10', due: '2026-12-30', now: now, id: id());
  final review = Review.fresh('evening', now, id());
  final water = HealthLog.fresh(kind: 'water', day: '2026-12-17', value: 750, note: '', now: now, id: id());
  final habit = Habit.fresh(name: 'Stretch', mode: 'challenge', when: 'morning', start: '2026-12-17', days: 14, area: 'personal', now: now, id: id());
  final mug = Portion.fresh(use: 'water', name: 'Office mug', amount: 300, unit: 'ml', icon: '☕', now: now, id: id());
  final meal = Meal.fresh(day: '2026-12-17', meal: 'dinner', text: 'Roti and paneer', place: 'home', area: 'personal', amount: 250, unit: 'g', protein: 22.5, kcal: 480, note: 'Light', now: now, id: id());
  final eggs = Grocery.fresh('Eggs', '12', now, id());
  final reel = InboxItem.fresh(title: 'Balcony reel', url: 'https://www.instagram.com/reel/DAbc123/', note: 'Before March', idea: 'plan', tags: ['garden'], area: 'personal', now: now, id: id());
  final chai = newEntry(area: 'personal', kind: 'spend', text: 'Chai', now: now, id: id(), amount: 2000, category: 'food', necessary: false);
  final loan = Pending.fresh(area: 'personal', side: 'mine', title: 'Gift share', amount: 200000, personId: person.id, day: '2026-12-10', due: '2026-12-21', why: 'She paid my share', method: 'cash', decisionId: settled.id, notes: 'Before Sunday', now: now, id: id());
  return [
    loan,
    loan.paidBack(50000, now),
    Pending.fresh(area: 'both', side: 'theirs', title: 'Signed copy', day: '2026-12-16', now: now, id: id()),
    newEntry(area: 'both', kind: 'note', text: 'A thought', now: now, id: id()),
    task,
    updateTask(task, now, status: 'progress'),
    newEntry(area: 'professional', kind: 'schedule', text: 'Dentist', now: now, id: id(), time: '16:30'),
    chai,
    chai.editMoney(now, why: 'With a friend', method: 'cash'),
    newEntry(area: 'personal', kind: 'received', text: 'Got back', now: now, id: id(), amount: 5000, personId: person.id),
    newBudget(2000000, now, id()),
    Limit.fresh('food', 500000, now, id()),
    person,
    person.update(now, colour: 'blue'),
    Contact.fresh(personId: person.id, day: '2026-12-17', how: 'met', note: 'Tea', now: now, id: id()),
    decision,
    updateTask(updateTask(task, now, status: 'progress'), now, status: 'blocked', blockedReason: 'Waiting for the form', projectId: 'p-1'),
    settled,
    settled.put('bylaw', '2027-01-01', now).marked(true, now),
    decision.changed(now, title: 'No phone at meals'),
    Point.fresh(decision.id, 'Weekends too?', now, id()),
    project,
    project.withProgress(50, now),
    HealthLog.fresh(kind: 'weight', day: '2026-12-17', value: 78.4, note: '', now: now, id: id()),
    newHealthTarget('stepsPerDay', 8000, now, id()),
    water,
    water.takenBack(now),
    HealthLog.fresh(kind: 'heart', day: '2026-12-16', value: 71, note: '52 to 128', fromPhone: true, now: now, id: id()),
    HealthLog.fresh(kind: 'mood', day: '2026-12-17', value: 4, note: 'Calm', now: now, id: id()),
    newHealthTarget('waterMl', 2500, now, id()),
    habit,
    habit.named(now, name: 'Stretch well', when: 'any', part: 'Gym log'),
    HabitTick.fresh(habit.id, '2026-12-17', true, now, id()),
    mug,
    mug.changed(now, {'hidden': true}),
    meal,
    meal.changed(now, {'place': 'outside'}),
    eggs,
    eggs.withGot(true, now),
    MealPlan.fresh('2026-12-18', 'lunch', 'Rajma', now, id()),
    updateTask(newEntry(area: 'personal', kind: 'task', text: 'Sort the papers', now: now, id: id()), now, labels: ['Bank', 'Clients'], notes: 'The blue folder'),
    LabelBook.basic.changed(now, [(name: 'Bank', colour: 'teal'), (name: 'Garden', colour: 'green')]),
    Sticky.fresh(text: 'Gas cylinder: book on Monday', colour: 'yellow', area: 'personal', now: now, id: id()),
    Planner.basic.changed(now, off: ['groceries'], own: ['Gym log']),
    PhoneSetup.fresh('phone-1', now, id()).changed(now, screenTime: true),
    Usage.fresh(const UsageDay(day: '2026-12-16', minutes: 95, pickups: 40, apps: [(app: 'com.instagram.android', name: 'Instagram', minutes: 61)]), 'phone-1', now, id()),
    UsageLimit.fresh(name: 'Social media', apps: [(app: 'com.instagram.android', name: 'Instagram')], minutes: 60, now: now, id: id()),
    reel,
    reel.changed(now, {'status': 'used', 'projectId': project.id}),
    review,
    review.started(now),
    Profile.empty.update(now, name: 'Prashant'),
  ];
}

Json jsonOf(Object r) => switch (r) {
      Entry e => Json.of(e.toJson()),
      Limit l => Json.of(l.toJson()),
      _ => (r as Rec).m,
    };
