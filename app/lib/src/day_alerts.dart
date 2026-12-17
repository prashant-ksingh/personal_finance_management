// Reminders beyond the schedule (owner 2026-12-17, D5 and D6): a morning brief, what is due, and the
// Sunday sit-down. Made on this phone; nothing goes through a server.

import 'board.dart';
import 'model.dart';
import 'pending.dart';
import 'tasks.dart';

/// Which reminders are on; a setting of this phone.
const reminderKinds = {
  'morning': ('Morning brief', 'At 08:00: your tasks, plans and what is due'),
  'due': ('Before something is due', 'At 18:00 the evening before, and at 10:00 on the day'),
  'sunday': ('Weekly sit-down', 'On Sunday at 18:00'),
};

Set<String> readReminders(String? kept) => kept == null ? reminderKinds.keys.toSet() : kept.split(',').where(reminderKinds.containsKey).toSet();

String _count(int n, String one, String many) => '$n ${n == 1 ? one : many}';

/// [entries]: the latest versions.
List<Alert> dayAlerts({
  required DateTime now,
  required Set<String> on,
  Iterable<Entry> entries = const [],
  Iterable<Pending> pending = const [],
  Iterable<Person> people = const [],
  Iterable<Contact> contacts = const [],
  int days = 7,
}) {
  final out = <Alert>[];
  final today = localDay(now);
  void add(String key, DateTime at, String title, String body) {
    if (at.isAfter(now)) out.add(Alert(stableId(key), at, title, body));
  }

  final open = openPending(pending).toList();
  String named(Pending p) => [?people.where((x) => x.id == p.personId).firstOrNull?.name, p.title, if (p.amount != null) formatRupees(p.left)].join(' · ');

  for (var i = 0; i < days; i++) {
    DateTime at(int hour) => DateTime(now.year, now.month, now.day + i, hour);
    final day = localDay(at(12)), next = localDay(DateTime(now.year, now.month, now.day + i + 1, 12));
    if (on.contains('morning')) {
      final tasks = entries.where((e) => e.kind == 'task' && !{'done', 'cancelled'}.contains(taskStatus(e)) && (e.due == day || (day == today && e.due != null && e.due!.compareTo(day) < 0))).toList();
      final plans = entries.where((e) => e.kind == 'schedule' && e.day == day).toList()..sort((a, b) => (a.time ?? '').compareTo(b.time ?? ''));
      final due = open.where((p) => p.due == day).toList();
      final talk = people.where((p) => dueForContact(p, contacts, at(8))).toList();
      final said = [
        if (tasks.isNotEmpty) _count(tasks.length, 'task', 'tasks'),
        if (plans.isNotEmpty) '${plans.length} at a set time',
        if (due.isNotEmpty) '${due.length} due',
      ];
      add('morning:$day', at(8), said.isEmpty ? 'Good morning. Nothing is due today.' : 'Today: ${said.join(', ')}',
          [for (final e in plans.take(2)) '${e.time} ${e.text}', for (final e in tasks.take(2)) e.text, for (final p in talk.take(1)) 'Talk to ${p.name}'].join(' · '));
    }
    if (on.contains('due')) {
      for (final p in open) {
        if (p.due == next) add('before:${p.id}:$next', at(18), 'Due tomorrow', named(p));
        if (p.due == day) add('due:${p.id}:$day', at(10), 'Due today', named(p));
      }
    }
    if (on.contains('sunday') && at(12).weekday == DateTime.sunday) add('sunday:$day', at(18), 'Weekly sit-down', 'About ten minutes: the week against its plan.');
  }
  return out..sort((a, b) => a.at.compareTo(b.at));
}
