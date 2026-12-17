// Tasks as a work board, the same rules as web/src/tasks.ts: status columns, priority,
// due day, label, T-numbers. Pure functions; a change is always a new version.

import 'board.dart';

const statusLabel = {'backlog': 'Backlog', 'todo': 'Todo', 'progress': 'In progress', 'blocked': 'Blocked', 'done': 'Done', 'cancelled': 'Cancelled'};
const priorityLabel = {'urgent': 'Urgent', 'high': 'High', 'medium': 'Medium', 'low': 'Low', 'none': 'None'};
const suggestedLabels = ['Bank', 'Health', 'Home', 'Clients', 'Papers', 'Family'];

/// Not finished and not cancelled.
const openStatuses = ['backlog', 'todo', 'progress', 'blocked'];
String taskStatus(Entry e) => e.status ?? 'todo';
int _rank(Entry e) => priorities.indexOf(e.priority ?? 'none');
String _dueOf(Entry e) => e.due ?? e.day;

/// The next version of a task.
/// What happened to a task, newest first, from its kept versions.
List<({String at, String words})> taskHistory(Iterable<Entry> entries, String id) {
  final all = entries.where((e) => e.id == id).toList()..sort((a, b) => a.version.compareTo(b.version));
  final out = <({String at, String words})>[];
  for (final (i, e) in all.indexed) {
    if (i == 0) {
      out.add((at: e.created, words: e.version == 1 ? 'Written' : 'Changed'));
      continue;
    }
    final was = all[i - 1];
    final said = [
      if (taskStatus(e) != taskStatus(was)) '${statusLabel[taskStatus(e)]}${e.blockedReason == null ? '' : ': ${e.blockedReason}'}',
      if ((e.priority ?? 'none') != (was.priority ?? 'none')) 'Priority: ${priorityLabel[e.priority ?? 'none']}',
      if (e.due != was.due) e.due == null ? 'No due day' : 'Due ${e.due!.split('-').reversed.join('/')}',
      if (e.allLabels.join(',') != was.allLabels.join(',')) e.allLabels.isEmpty ? 'No labels' : 'Labels: ${e.allLabels.join(', ')}',
      if (e.projectId != was.projectId) e.projectId == null ? 'Out of its project' : 'Moved to a project',
      if (e.text != was.text) 'New words',
      if (e.notes != was.notes) 'Notes changed',
    ];
    if (said.isNotEmpty) out.add((at: e.created, words: said.join(' · ')));
  }
  return out.reversed.toList();
}

Entry updateTask(Entry e, DateTime now, {String? text, String? status, String? priority, String? due, String? label, List<String>? labels, String? notes, String? blockedReason, String? projectId, bool clearDue = false, bool clearLabel = false, bool clearProject = false}) {
  if (e.kind != 'task') throw ArgumentError('Only tasks change this way.');
  final t = text?.trim();
  if (t != null && (t.isEmpty || t.length > maxText)) throw ArgumentError('Write the task.');
  if (status != null && !taskStatuses.contains(status)) throw ArgumentError('Pick a status.');
  if (priority != null && !priorities.contains(priority)) throw ArgumentError('Pick a priority.');
  if (due != null && !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(due)) throw ArgumentError('A due day is YYYY-MM-DD.');
  final l = label?.trim();
  if (l != null && (l.isEmpty || l.length > maxLabel)) throw ArgumentError('A label is 1 to 40 letters.');
  final n = notes?.trim();
  if (n != null && n.length > maxText) throw ArgumentError('Notes are up to $maxText letters.');
  final ls = labels?.map((x) => x.trim()).toList();
  if (ls != null) {
    if (ls.any((x) => x.isEmpty || x.length > maxLabel)) throw ArgumentError('A label is 1 to 40 letters.');
    if (ls.length > maxTaskLabels) throw ArgumentError('Up to $maxTaskLabels labels on one task.');
    if (ls.toSet().length < ls.length) throw ArgumentError('That label is there already.');
  }
  final r = (blockedReason ?? e.blockedReason)?.trim() ?? '';
  if ((status ?? taskStatus(e)) == 'blocked' && (r.isEmpty || r.length > maxBlocked)) throw ArgumentError('Say what is blocking it.');
  if (projectId != null && (projectId.isEmpty || projectId.length > 100)) throw ArgumentError('Pick a project.');
  return e.next(now, text: t, status: status, priority: priority, due: clearDue ? '' : due, label: clearLabel ? '' : l, labels: ls, notes: n, blockedReason: r, projectId: clearProject ? '' : projectId);
}

String nextDay(String day) {
  final p = day.split('-').map(int.parse).toList();
  return localDay(DateTime.utc(p[0], p[1], p[2] + 1));
}

/// T-1, T-2… by when each task was first written (all versions given), then id.
Map<String, String> taskRefs(Iterable<Entry> all) {
  final first = <String, String>{};
  for (final e in all) {
    if (e.kind != 'task') continue;
    final f = first[e.id];
    if (f == null || e.created.compareTo(f) < 0) first[e.id] = e.created;
  }
  final order = first.entries.toList()..sort((a, b) => a.value == b.value ? a.key.compareTo(b.key) : a.value.compareTo(b.value));
  return {for (var i = 0; i < order.length; i++) order[i].key: 'T-${i + 1}'};
}

/// Latest versions in, one column for each status out: open ones most urgent first, closed ones newest first.
Map<String, List<Entry>> board(Iterable<Entry> latest) {
  final out = {for (final s in taskStatuses) s: <Entry>[]};
  for (final e in latest) {
    if (e.kind == 'task') out[taskStatus(e)]!.add(e);
  }
  int open(Entry a, Entry b) {
    final r = _rank(a) - _rank(b);
    if (r != 0) return r;
    final d = _dueOf(a).compareTo(_dueOf(b));
    return d != 0 ? d : a.created.compareTo(b.created);
  }

  int closed(Entry a, Entry b) {
    final d = _dueOf(b).compareTo(_dueOf(a));
    return d != 0 ? d : b.created.compareTo(a.created);
  }

  for (final s in taskStatuses) {
    out[s]!.sort(s == 'done' || s == 'cancelled' ? closed : open);
  }
  return out;
}

/// Today's list: open tasks due today or late, and tasks done today.
List<Entry> todayTasks(Iterable<Entry> latest, String day) {
  final b = board(latest);
  return [
    ...[...b['todo']!, ...b['progress']!, ...b['blocked']!].where((e) => _dueOf(e).compareTo(day) <= 0),
    ...b['done']!.where((e) => _dueOf(e) == day),
  ];
}

/// A project's work items, and how many are done. Cancelled ones do not count.
({List<Entry> items, int done, int total}) projectWork(Iterable<Entry> latest, String projectId) {
  final items = latest.where((e) => e.kind == 'task' && e.projectId == projectId).toList();
  return (items: items, done: items.where((e) => taskStatus(e) == 'done').length, total: items.where((e) => taskStatus(e) != 'cancelled').length);
}
