import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';
import 'package:prfc_app/src/labels.dart';
import 'package:prfc_app/src/tasks.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);
  Entry task(String id, List<String> labels) => updateTask(newEntry(area: 'personal', kind: 'task', text: id, now: now, id: id), now, labels: labels);

  test('several labels: the first is also the old single one, and an old single one is read', () {
    final old = newEntry(area: 'personal', kind: 'task', text: 'x', now: now, id: 't', label: 'Home');
    expect(old.allLabels, ['Home']);
    final two = updateTask(old, now, labels: ['Bank', 'Home']);
    expect((two.label, two.allLabels.join()), ('Bank', 'BankHome'));
    expect(Entry.fromJson(two.toJson(), two.id, two.version)!.allLabels, ['Bank', 'Home']);
    expect(updateTask(two, now, labels: ['Home']).toJson().containsKey('labels'), isFalse);
    expect(updateTask(two, now, labels: []).allLabels, isEmpty);
    expect(updateTask(two, now, status: 'done').allLabels, ['Bank', 'Home']);
    expect(updateTask(two, now, label: 'Papers').allLabels, ['Papers']);
    for (final bad in [['a', 'a'], [''], ['x' * 41], [for (var i = 0; i < 11; i++) 'l$i']]) {
      expect(() => updateTask(old, now, labels: bad), throwsArgumentError);
    }
    for (final bad in <Object>[['Home', 'Bank'], ['Bank'], 'Bank', ['Bank', 3]]) {
      expect(Entry.fromJson({...two.toJson(), 'labels': bad}, two.id, two.version), isNull);
    }
  });

  test('notes and history of a task', () {
    final a = newEntry(area: 'personal', kind: 'task', text: 'Pay the rent', now: now, id: 't');
    final b = updateTask(a, now, status: 'blocked', blockedReason: 'Bank closed', notes: ' By transfer ');
    final c = updateTask(b, now, status: 'done', due: '2026-12-18', text: 'Pay rent');
    expect(c.notes, 'By transfer');
    expect(Entry.fromJson(c.toJson(), c.id, c.version)!.notes, 'By transfer');
    expect(updateTask(c, now, notes: ' ').toJson().containsKey('notes'), isFalse);
    expect(Entry.fromJson({...c.toJson(), 'notes': ''}, c.id, c.version), isNull);
    expect([for (final h in taskHistory([c, a, b], 't')) h.words], ['Done · Due 18/12/2026 · New words', 'Blocked: Bank closed · Notes changed', 'Written']);
  });

  test('the list: basic until changed, no double names, refused when broken', () {
    final a = LabelBook.basic.changed(now, [(name: ' Garden ', colour: 'green')]);
    expect((currentLabels([]).names.length, currentLabels([a]).names.single, a.colourOf('Garden'), a.colourOf('Gone')), (6, 'Garden', 'green', 'grey'));
    expect(() => a.changed(now, [(name: 'A', colour: 'red'), (name: 'a', colour: 'blue')]), throwsArgumentError);
    expect(LabelBook.valid(a.m), isTrue);
    expect(LabelBook.valid({...a.m, 'list': [{'name': 'A', 'colour': 'pink'}]}), isFalse);
  });

  test('a renamed label is put on its tasks; two that become one are kept once', () {
    final out = renamedTasks([task('a', ['Home', 'Bank']), task('b', ['Papers'])], {'Home': 'Bank'}, now);
    expect([for (final e in out) (e.id, e.allLabels.join())], [('a', 'Bank')]);
  });

  test('the same id, colours and first labels as the website', () {
    final ts = File('../web/src/labels.ts').readAsStringSync();
    expect(ts, contains("LABELS_ID = '$labelsId'"));
    for (final c in labelColourName.entries) {
      expect(ts, contains("${c.key}: '${c.value}'"));
    }
    for (final l in LabelBook.basic.list) {
      expect(ts, contains("{ name: '${l.name}', colour: '${l.colour}' }"));
    }
  });
}
