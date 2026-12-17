// What needs the owner first on each tab (owner 2026-12-17, D28): late or close returns, late
// promises, limits crossed, decisions to review. The same rules as web/src/on-top.ts.

import 'board.dart';
import 'model.dart';
import 'pending.dart';
import 'tasks.dart';

/// [bad]: late or crossed, otherwise only close. [tab] and [card]: the record it opens.
typedef TopRow = ({String key, String title, String sub, bool bad, String? tab, String? card});

/// A day this many days away, or nearer, is close.
const _closeDays = 3;
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
String _words(String day) => '${int.parse(day.substring(8))} ${_months[int.parse(day.substring(5, 7)) - 1]}';

/// [entries] are the latest versions.
List<TopRow> onTop(
  String tab, {
  required DateTime now,
  Iterable<Entry> entries = const [],
  Iterable<Limit> limits = const [],
  Iterable<Pending> pending = const [],
  Iterable<Person> people = const [],
  Iterable<Project> projects = const [],
  Iterable<Decision> decisions = const [],
}) {
  final today = localDay(now), month = monthOf(now);
  final soon = localDay(DateTime(now.year, now.month, now.day + _closeDays));
  String dueWords(String d) => d.compareTo(today) < 0 ? 'was due ${_words(d)}, passed' : (d == today ? 'due today' : 'due ${_words(d)}, close');
  final due = openPending(pending).where((p) => p.due != null && p.due!.compareTo(soon) <= 0).toList();
  TopRow pendingRow(Pending p, [String to = 'pending']) => (
        key: p.id,
        title: [?people.where((x) => x.id == p.personId).firstOrNull?.name, p.title, if (p.amount != null) formatRupees(p.left)].join(' · '),
        sub: '${p.kindWords} · ${dueWords(p.due!)}',
        bad: p.lateOn(today),
        tab: to,
        card: to == 'people' ? p.personId : p.id,
      );
  List<TopRow> lateFirst(List<TopRow> rows) => [...rows.where((r) => r.bad), ...rows.where((r) => !r.bad)];
  TopRow crossed(String key, String title, int used, int limit) => (key: key, title: title, sub: '${formatRupees(used)} of ${formatRupees(limit)} this month', bad: true, tab: null, card: null);

  switch (tab) {
    case 'home':
      // The brief, and the week's list: each opens the person, or the thing itself.
      final known = {for (final p in people) p.id};
      return [
        for (final p in due) pendingRow(p, known.contains(p.personId) ? 'people' : 'pending'),
        for (final t in ['decisions', 'projects']) ...onTop(t, now: now, projects: projects, decisions: decisions),
      ];
    case 'money':
      final money = moneyLeft(entries, month);
      final caps = currentLimits(limits);
      final used = <String, int>{};
      for (final e in entries) {
        if (e.kind == 'spend' && e.day.startsWith('$month-')) used[e.category ?? 'other'] = (used[e.category ?? 'other'] ?? 0) + (e.amount ?? 0);
      }
      return lateFirst([
        if (money.budget != null && money.spent > money.budget!) crossed('budget', 'Over the monthly budget by ${formatRupees(money.spent - money.budget!)}', money.spent, money.budget!),
        for (final c in categoryLabel.keys)
          if (caps[c] != null && (used[c] ?? 0) > caps[c]!) crossed('limit-$c', 'Over the ${categoryLabel[c]} limit by ${formatRupees(used[c]! - caps[c]!)}', used[c]!, caps[c]!),
        for (final p in due)
          if (p.amount != null) pendingRow(p),
      ]);
    case 'pending':
      return due.map(pendingRow).toList();
    case 'people':
      return lateFirst([
        for (final p in due)
          if (people.any((x) => x.id == p.personId)) pendingRow(p, 'people'),
        for (final p in people)
          if (overPersonLimit(p, entries, month, 0) case final over when over > 0)
            (key: 'over-${p.id}', title: '${p.name}: over the limit by ${formatRupees(over)}', sub: 'At most ${formatRupees(p.monthlyLimit!)} a month', bad: true, tab: 'people', card: p.id),
      ]);
    case 'tasks':
      final late = entries.where((e) => e.kind == 'task' && e.due != null && e.due!.compareTo(today) < 0 && openStatuses.contains(taskStatus(e))).toList()
        ..sort((a, b) => a.due != b.due ? a.due!.compareTo(b.due!) : a.id.compareTo(b.id));
      return [for (final e in late) (key: e.id, title: e.text, sub: dueWords(e.due!), bad: true, tab: 'tasks', card: e.id)];
    case 'projects':
      // Behind (and past its day) is already said on this tab.
      final rows = projects.where((p) => p.open && (p.status == 'blocked' || (p.due.compareTo(today) >= 0 && p.due.compareTo(soon) <= 0))).toList()
        ..sort((a, b) => a.due != b.due ? a.due.compareTo(b.due) : a.id.compareTo(b.id));
      return [
        for (final p in rows)
          (key: p.id, title: p.name, sub: p.status == 'blocked' ? 'Blocked: ${p.blockedReason}' : dueWords(p.due), bad: p.status == 'blocked', tab: 'projects', card: p.id),
      ];
    case 'decisions':
      int hours(Decision d) => (d.bindingAt.difference(now).inMinutes / 60).ceil().clamp(1, 48);
      final cooling = decisions.where((d) => d.sectionAt(now) == 'pending' && d.bindingAt.difference(now) <= const Duration(hours: 24)).toList()..sort((a, b) => a.bindingAt.compareTo(b.bindingAt));
      TopRow row(Decision d, String sub) => (key: d.id, title: d.title, sub: sub, bad: false, tab: 'decisions', card: d.id);
      return [
        for (final d in decisions)
          if (d.sectionAt(now) == 'review') row(d, 'Marked for the evening review'),
        for (final d in cooling) row(d, 'Cooling: binds in ${hours(d)} h'),
      ];
  }
  return const [];
}
