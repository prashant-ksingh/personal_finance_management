import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/tasks.dart';

final now = DateTime.utc(2026, 12, 16, 4);
List<int> bytes(Map<String, Object?> m) => utf8.encode(jsonEncode(m));

void main() {
  test('projects and tasks: Blocked needs a reason; a task can belong to a project (D21)', () {
    final t = DateTime(2026, 12, 17, 9);
    final p = newProject(name: 'Kitchen', area: 'personal', start: '2026-12-10', due: '2027-02-01', now: t, id: 'k');
    expect(() => p.withStatus('blocked', t), throwsArgumentError);
    final b = p.withStatus('blocked', t, blockedBy: ' No permit ');
    expect((b.blockedReason, b.open, Project.valid(b.m)), ('No permit', true, true));
    expect(b.withStatus('active', t).blockedReason, isNull);
    expect(Project.valid({...p.m, 'status': 'blocked'}), isFalse);
    for (final old in ['active', 'paused', 'done']) {
      expect(Project.valid({...p.m, 'status': old}), isTrue);
    }
    final a = newEntry(area: 'personal', kind: 'task', text: 'Tiles', now: t, id: 'a', projectId: 'k', due: '2026-12-17');
    expect(() => updateTask(a, t, status: 'blocked'), throwsArgumentError);
    final c = updateTask(a, t, status: 'blocked', blockedReason: 'Shop is shut');
    expect((c.blockedReason, c.projectId, updateTask(c, t, priority: 'high').blockedReason), ('Shop is shut', 'k', 'Shop is shut'));
    expect(todayTasks([c], '2026-12-17'), [c]);
    final d = updateTask(c, t, status: 'done');
    expect((d.blockedReason, d.projectId), (null, 'k'));
    expect(updateTask(d, t, clearProject: true).projectId, isNull);
    expect((projectWork([d], 'k').done, projectWork([d], 'k').total), (1, 1));
    expect(Entry.fromJson({...c.toJson(), 'blockedReason': null}, 'a', 2), isNull);
    expect(Entry.fromJson(c.toJson(), 'a', 2)!.projectId, 'k');
  });

  test('people: the full record, the rating and its history (D25, D26)', () {
    final t = DateTime(2026, 12, 17, 9);
    final a = Person.fresh(name: 'Ravi', relation: 'friend', now: t, id: 'p');
    expect(a.ratingShown, isNull);
    final b = a.update(t, colour: 'orange');
    expect((b.ratingShown, b.rating), (5, null));
    final c = b.rated(7, ' late twice ', t);
    final d = c.about(t, name: ' Ravi K ', relation: 'cousin', known: ' School ', keepInTouchDays: null);
    expect((d.name, d.known, d.rating, d.ratingWhy, d.colour, d.version), ('Ravi K', 'School', 7, 'late twice', 'orange', 4));
    final e = d.rated(2, '', t);
    expect([for (final h in ratingHistory([e, a, c, b, d], 'p')) (h.value, h.why)], [(2, null), (7, 'late twice')]);
    expect(ratingWords.length, 11);
    expect(() => a.rated(11, '', t), throwsArgumentError);
    expect(() => a.about(t, name: ' ', relation: '', known: '', keepInTouchDays: null), throwsArgumentError);
    expect(Person.valid({...e.m, 'rating': 11}), isFalse);
    expect(Person.valid({...a.m, 'ratingWhy': 'x'}), isFalse);
  });

  test('decisions: the section, put in place, marked for review, and what is refused (D24)', () {
    final t = DateTime(2026, 12, 15, 20);
    final later = t.add(const Duration(hours: 25));
    final d = Decision.fresh(area: 'personal', title: 'No loans', reason: '', coolingHours: 24, now: t, id: 'd');
    expect((d.sectionAt(t), d.sectionAt(later)), ('pending', 'locked'));
    expect(() => d.put('implemented', '2027-01-01', t), throwsArgumentError);
    expect(() => d.put('implemented', '', later), throwsArgumentError);
    final m = d.marked(true, later);
    expect(m.sectionAt(later), 'review');
    final p = m.put('bylaw', '2027-01-01', later);
    expect((p.sectionAt(later), p.review, p.effective, p.statusAt(later)), ('placed', false, '2027-01-01', 'binding'));
    expect(Decision.valid(p.m), isTrue);
    expect(Decision.valid({...p.m, 'effective': null}), isFalse);
    expect(Decision.valid({...p.m, 'placed': 'shelf'}), isFalse);
    final law = Decision({...p.m, 'bylawId': 'b1'});
    expect(law.refusal('place', later), contains('bylaw now'));
  });

  group('time stamps', () {
    test('written like the website: milliseconds and Z', () {
      expect(isoOf(DateTime.utc(2026, 12, 16, 4, 0, 0, 123, 456)), '2026-12-16T04:00:00.123Z');
    });
  });

  group('tasks', () {
    test('status, priority, due, label survive the stored form', () {
      final e = newEntry(area: 'professional', kind: 'task', text: 'File the GST papers', now: now, id: 't1', status: 'progress', priority: 'urgent', due: '2026-12-18', label: 'Papers');
      final back = (decode(encode(e), 't1', 1) as EntryRecord).entry;
      expect([back.status, back.priority, back.due, back.label], ['progress', 'urgent', '2026-12-18', 'Papers']);
    });
    test('old tasks with no status are Todo; status only on tasks', () {
      expect(taskStatus(newEntry(area: 'both', kind: 'task', text: 'x', now: now, id: 'a')), 'todo');
      expect(() => newEntry(area: 'both', kind: 'note', text: 'n', now: now, id: 'n', status: 'done'), throwsArgumentError);
    });
    test('bad values from the store are refused', () {
      final e = newEntry(area: 'both', kind: 'task', text: 'x', now: now, id: 'b').toJson();
      for (final bad in [{'status': 'later'}, {'priority': 'huge'}, {'due': '16-12-2026'}, {'label': 'x' * 41}]) {
        expect(decode(bytes({...e, ...bad}), 'b', 1), isNull);
      }
    });
    test('a change is a new version; clearing removes', () {
      final e = newEntry(area: 'personal', kind: 'task', text: 'Call the bank', now: now, id: 't3', due: '2026-12-20', label: 'Bank');
      final n = updateTask(e, now.add(const Duration(hours: 1)), status: 'done', clearDue: true, clearLabel: true);
      expect([n.version, n.status, n.due, n.label], [2, 'done', null, null]);
      expect(e.status, isNull);
    });
    test('T-numbers by first written; columns most urgent first; today', () {
      Entry t(String id, String text, DateTime at, {String? status, String? priority, String? due}) =>
          newEntry(area: 'personal', kind: 'task', text: text, now: at, id: id, status: status, priority: priority, due: due);
      final a = t('b', 'first', DateTime.utc(2026, 12, 1));
      final b = t('a', 'second', DateTime.utc(2026, 12, 2));
      final refs = taskRefs([b, updateTask(a, DateTime.utc(2026, 12, 10), status: 'done'), a]);
      expect([refs['b'], refs['a']], ['T-1', 'T-2']);
      final list = [
        t('1', 'low', now, priority: 'low'),
        t('2', 'urgent', now, priority: 'urgent'),
        t('3', 'progress', now, status: 'progress', due: '2026-12-15'),
        t('4', 'backlog', now, status: 'backlog'),
        t('5', 'done today', now, status: 'done', due: '2026-12-16'),
        t('7', 'tomorrow', now, due: '2026-12-17'),
      ];
      expect(board(list)['todo']!.map((e) => e.id), ['2', '1', '7']);
      expect(todayTasks(list, '2026-12-16').map((e) => e.id).toSet(), {'1', '2', '3', '5'});
      expect(nextDay('2026-12-31'), '2027-01-01');
    });
  });

  group('money with a person', () {
    final ravi = Person.fresh(name: 'Ravi', relation: 'friend', now: now, id: 'p-ravi');
    Entry gave(String id, String day, int amount) => newEntry(area: 'personal', kind: 'spend', text: 'x', now: now, id: id, day: day, amount: amount, category: 'family', personId: 'p-ravi');
    Entry got(String id, String day, int amount) => newEntry(area: 'personal', kind: 'received', text: 'back', now: now, id: id, day: day, amount: amount, personId: 'p-ravi');
    final list = [gave('s1', '2026-12-11', 150000), got('r1', '2026-12-04', 90000), gave('s2', '2026-11-20', 300000), got('r2', '2026-11-28', 100000)];
    test('totals, history, limit', () {
      expect(personMoney(list, 'p-ravi', '2026-12'), (gave: 450000, got: 190000, monthGave: 150000, monthGot: 90000));
      expect(personHistory(list, 'p-ravi').map((e) => e.id), ['s1', 'r1', 'r2', 's2']);
      final p = ravi.update(now, colour: 'orange', monthlyLimit: 200000);
      expect(overPersonLimit(p, list, '2026-12', 100000), 50000);
      expect(overPersonLimit(ravi, list, '2026-12', 9999999), 0);
    });
    test('received needs an amount, nobody named is fine (D36); a comment stays through an edit; a person only on money', () {
      final salary = newEntry(area: 'personal', kind: 'received', text: 'Salary', now: now, id: 'x', amount: 100, notes: ' December ');
      expect((salary.personId, salary.notes), (null, 'December'));
      expect(Entry.fromJson(salary.toJson(), 'x', 1)?.notes, 'December');
      expect(salary.editMoney(now, amount: 200).notes, 'December');
      expect(salary.editMoney(now, notes: '').notes, isNull);
      expect(() => newEntry(area: 'personal', kind: 'received', text: 'Salary', now: now, id: 'x'), throwsArgumentError);
      expect(() => newEntry(area: 'personal', kind: 'note', text: 'x', now: now, id: 'x', personId: 'p'), throwsArgumentError);
    });
    test('a person written by the website is read; a bad colour is refused', () {
      final web = {'type': 'person', 'id': 'p1', 'version': 2, 'created': '2026-12-16T04:00:00.000Z', 'name': 'Didi', 'relation': 'sister', 'notes': '', 'status': 'active', 'colour': 'blue', 'monthlyLimit': 300000, 'keepInTouchDays': 7};
      final r = decode(bytes(web), 'p1', 2) as OtherRecord;
      final p = r.rec as Person;
      expect([p.name, p.colour, p.monthlyLimit, p.keepInTouchDays], ['Didi', 'blue', 300000, 7]);
      expect(decode(bytes({...web, 'colour': 'pink'}), 'p1', 2), isNull);
    });
  });

  group('people contact', () {
    test('due when the gap has passed', () {
      final p = Person.fresh(name: 'Ravi', relation: '', now: now, id: 'p', keepInTouchDays: 7);
      final c = Contact.fresh(personId: 'p', day: '2026-12-01', how: 'call', note: '', now: now, id: 'c');
      expect(daysSince(p, [c], DateTime(2026, 12, 16, 10)), 15);
      expect(dueForContact(p, [c], DateTime(2026, 12, 16, 10)), isTrue);
      expect(dueForContact(p, [Contact.fresh(personId: 'p', day: '2026-12-15', how: 'met', note: '', now: now, id: 'c2')], DateTime(2026, 12, 16, 10)), isFalse);
    });
  });

  group('decisions', () {
    test('cooling, then binding; only cooling can change; closed stays closed', () {
      final d = Decision.fresh(area: 'personal', title: 'No loans to friends', reason: '', coolingHours: 24, now: now, id: 'd');
      expect(d.statusAt(now.add(const Duration(hours: 1))), 'cooling');
      expect(d.statusAt(now.add(const Duration(hours: 25))), 'binding');
      expect(() => d.withdrawn(now.add(const Duration(hours: 30))), throwsArgumentError);
      final w = d.withdrawn(now.add(const Duration(hours: 2)));
      expect([w.version, w.statusAt(now.add(const Duration(days: 9)))], [2, 'withdrawn']);
    });
    test('a website decision with an end date expires after it', () {
      final web = {'type': 'decision', 'id': 'd2', 'version': 1, 'created': '2026-12-01T04:00:00.000Z', 'area': 'both', 'title': 'Gym 4 days', 'reason': '', 'startedAt': '2026-12-01T04:00:00.000Z', 'coolingHours': 48, 'status': 'cooling', 'endDate': '2026-12-10'};
      final d = (decode(bytes(web), 'd2', 1) as OtherRecord).rec as Decision;
      expect(d.statusAt(DateTime(2026, 12, 9, 12)), 'binding');
      expect(d.statusAt(DateTime(2026, 12, 11, 12)), 'expired');
      expect(decode(bytes({...web, 'coolingHours': 12}), 'd2', 1), isNull);
    });
  });

  group('projects', () {
    test('expected progress, behind, and a progress update', () {
      final web = {'type': 'project', 'id': 'pr', 'version': 1, 'created': '2026-12-01T04:00:00.000Z', 'name': 'Flat interiors', 'area': 'personal', 'start': '2026-12-01', 'due': '2026-12-31', 'progress': 10, 'status': 'active'};
      final p = (decode(bytes(web), 'pr', 1) as OtherRecord).rec as Project;
      expect(p.expected(DateTime(2026, 12, 16, 12)), 50);
      expect(p.behind(DateTime(2026, 12, 16, 12)), isTrue);
      final n = p.withProgress(45, now, reason: 'Tiles late');
      expect([n.version, n.progress, n.behindReason], [2, 45, 'Tiles late']);
      expect(p.withProgress(100, now).status, 'done');
    });
  });

  group('health', () {
    test('logs within the rules; week summary from Monday', () {
      expect(() => HealthLog.fresh(kind: 'walk', day: '2026-12-16', value: 0, note: '', now: now, id: 'h'), throwsArgumentError);
      final logs = [
        HealthLog.fresh(kind: 'walk', day: '2026-12-14', value: 6000, note: '', now: now, id: 'h1'),
        HealthLog.fresh(kind: 'walk', day: '2026-12-15', value: 4000, note: '', now: now, id: 'h2'),
        HealthLog.fresh(kind: 'workout', day: '2026-12-16', value: 40, note: '', now: now, id: 'h3'),
        HealthLog.fresh(kind: 'walk', day: '2026-12-13', value: 9000, note: '', now: now, id: 'old'),
      ];
      final w = weekSummary(logs, DateTime(2026, 12, 16, 12));
      expect([w.workouts, w.steps, w.stepsPerDay], [1, 10000, 3333]);
      expect(weekOf(DateTime(2026, 12, 16, 12)), (start: '2026-12-14', end: '2026-12-20'));
    });
  });

  group('reviews', () {
    test('keys and bounds like the website; finish and absent', () {
      final t = DateTime(2026, 12, 16, 21, 30);
      expect(periodKey('evening', t), '2026-12-16');
      expect(periodKey('weekly', t), 'W2026-12-14');
      expect(periodKey('monthly', t), '2026-12');
      final r = Review.fresh('evening', t, 'r1');
      expect(r.scheduledAt, isoOf(DateTime(2026, 12, 16, 21)));
      final open = r.started(t);
      final done = open.finished('Good day', t.add(const Duration(minutes: 10)), plan: ['e1']);
      expect([done.status, done.version, done.plan], ['done', 3, ['e1']]);
      expect(() => Review.fresh('weekly', t, 'w').absent(' ', t), throwsArgumentError);
      expect(Review.fresh('weekly', t, 'w').absent('Travel', t).status, 'absent');
    });
    test('a website review is read', () {
      final web = {'type': 'review', 'id': 'r', 'version': 2, 'created': '2026-12-16T15:00:00.000Z', 'period': 'evening', 'key': '2026-12-16', 'scheduledAt': '2026-12-16T15:30:00.000Z', 'status': 'open', 'moves': [], 'startedAt': '2026-12-16T15:31:00.000Z'};
      expect((decode(bytes(web), 'r', 2) as OtherRecord).rec, isA<Review>());
    });
  });

  group('other records', () {
    test('bylaws in force by number; profile; points; files kept but not shown', () {
      Map<String, Object?> law(String id, int n, String st) => {'type': 'bylaw', 'id': id, 'version': 1, 'created': '2026-12-13T04:00:00.000Z', 'number': n, 'title': 'T$n', 'text': 'x', 'status': st};
      final laws = [for (final m in [law('b2', 2, 'in-force'), law('b1', 1, 'in-force'), law('b3', 3, 'repealed')]) (decode(bytes(m), m['id'] as String, 1) as OtherRecord).rec as Bylaw];
      expect(inForce(laws).map((b) => b.number), [1, 2]);
      final prof = {'type': 'profile', 'id': 'profile', 'version': 3, 'created': '2026-12-16T04:00:00.000Z', 'name': 'Prashant', 'theme': 'dark', 'hideNames': true};
      expect(((decode(bytes(prof), 'profile', 3) as OtherRecord).rec as Profile).name, 'Prashant');
      expect(decode(bytes({'type': 'file', 'id': 'f', 'version': 1, 'created': '2026-12-16T04:00:00.000Z'}), 'f', 1), isNull);
    });
  });

  test('profile id is the same UUID as the website (2026-12-17: "profile" was refused by the server and stopped sync)', () {
    expect(profileId, '70f11e00-0000-4000-8000-000000000001');
    final old = Profile({'type': 'profile', 'id': legacyProfileId, 'version': 3, 'created': '2026-12-16T04:00:00.000Z', 'name': 'Prashant', 'theme': 'dark', 'hideNames': true});
    expect(Profile.valid(old.m), isTrue, reason: 'old profiles still read');
    final next = old.update(DateTime.utc(2026, 12, 17), theme: 'light');
    expect(next.m['id'], profileId);
    expect(next.version, 4);
    expect(currentProfile([old, next]).theme, 'light');
    expect(Profile.empty.m['id'], profileId);
  });

  test('looks: the same five as the website; an unknown one is refused', () {
    expect(themes, ['system', 'peach', 'light', 'plum', 'dark', 'device']);
    expect({for (final t in themes) pickOf(t)}, themePicks.toSet());
    for (final t in themes) {
      expect(Profile.valid(Profile.empty.update(DateTime.utc(2026, 12, 17), theme: t).m), isTrue, reason: t);
    }
    expect(() => Profile.empty.update(DateTime.utc(2026, 12, 17), theme: 'glass'), throwsArgumentError);
    expect(Profile.valid({...Profile.empty.m, 'theme': 'glass'}), isFalse);
  });
}
