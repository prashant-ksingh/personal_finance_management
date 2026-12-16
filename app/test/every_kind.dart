// One of every record the phone can save, made by the real factories (tests only).

import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/tasks.dart';

/// [Entry], [Limit] and [Rec] objects, as AppState.save takes them.
List<Object> oneOfEveryKind(DateTime now, String Function() id) {
  final task = newEntry(area: 'professional', kind: 'task', text: 'Call the bank', now: now, id: id());
  final person = Person.fresh(name: 'Anita', relation: 'Friend', now: now, id: id(), keepInTouchDays: 30);
  final decision = Decision.fresh(area: 'both', title: 'No phone at dinner', reason: 'Family time', coolingHours: 24, now: now, id: id());
  final project = newProject(name: 'Balcony garden', area: 'personal', start: '2026-12-10', due: '2026-12-30', now: now, id: id());
  final review = Review.fresh('evening', now, id());
  return [
    newEntry(area: 'both', kind: 'note', text: 'A thought', now: now, id: id()),
    task,
    updateTask(task, now, status: 'progress'),
    newEntry(area: 'professional', kind: 'schedule', text: 'Dentist', now: now, id: id(), time: '16:30'),
    newEntry(area: 'personal', kind: 'spend', text: 'Chai', now: now, id: id(), amount: 2000, category: 'food', necessary: false),
    newEntry(area: 'personal', kind: 'received', text: 'Got back', now: now, id: id(), amount: 5000, personId: person.id),
    newBudget(2000000, now, id()),
    Limit.fresh('food', 500000, now, id()),
    person,
    person.update(now, colour: 'blue'),
    Contact.fresh(personId: person.id, day: '2026-12-17', how: 'met', note: 'Tea', now: now, id: id()),
    decision,
    decision.changed(now, title: 'No phone at meals'),
    Point.fresh(decision.id, 'Weekends too?', now, id()),
    project,
    project.withProgress(50, now),
    HealthLog.fresh(kind: 'weight', day: '2026-12-17', value: 78.4, note: '', now: now, id: id()),
    newHealthTarget('stepsPerDay', 8000, now, id()),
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
