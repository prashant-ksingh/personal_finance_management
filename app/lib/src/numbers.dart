// The four numbers at the top of a tab (owner 2026-12-17, D33). The same rules and words as
// web/src/numbers.ts.

import 'board.dart';
import 'model.dart';
import 'pending.dart';
import 'tasks.dart';

/// [show]: rupees, number, hours, kg or percent. [tone]: good, bad or nothing.
typedef Num = ({String label, num? value, String show, String note, String? tone});

String numWords(String show, num v) => switch (show) {
      'rupees' => formatRupees(v.round()),
      'number' => groupDigits(v.round()),
      _ => '${_short(v)}${show == 'hours' ? ' h' : show == 'kg' ? ' kg' : '%'}',
    };

String _short(num v) {
  final r = (v * 10).round() / 10;
  return r == r.roundToDouble() ? '${r.round()}' : '$r';
}

/// 12345 as 12,345; the same grouping as money.
String groupDigits(int n) => formatRupees(n * 100).replaceFirst('₹', '');

/// Spent by this day of the month against the same days of the month before.
({String words, bool more})? againstLastMonth(Iterable<Entry> latest, DateTime now) {
  int upTo(DateTime first) {
    final month = monthOf(first), last = '$month-${two(now.day)}';
    return latest.where((e) => e.kind == 'spend' && e.day.startsWith('$month-') && e.day.compareTo(last) <= 0).fold(0, (s, e) => s + (e.amount ?? 0));
  }

  final was = upTo(DateTime(now.year, now.month - 1)), now_ = upTo(DateTime(now.year, now.month));
  if (was == 0) return null;
  final pct = ((now_ - was) * 100 / was).round();
  return (words: pct == 0 ? 'the same as by this day last month' : '${pct.abs()}% ${pct > 0 ? 'more' : 'less'} than by this day last month', more: pct > 0);
}

String _count(int n, String one, [String? many]) => '$n ${n == 1 ? one : many ?? '${one}s'}';

/// [latest]: the newest versions of the entries. [people]: those still kept.
List<Num> numbersFor(
  String tab, {
  required DateTime now,
  Iterable<Entry> latest = const [],
  Iterable<Pending> pending = const [],
  Iterable<Person> people = const [],
  Iterable<Contact> contacts = const [],
  Iterable<Project> projects = const [],
  Iterable<Review> reviews = const [],
  Iterable<HealthLog> health = const [],
  Map<String, num> targets = const {},
}) {
  final today = localDay(now), month = monthOf(now);
  final tasks = latest.where((e) => e.kind == 'task').toList();
  final openTasks = tasks.where((e) => openStatuses.contains(taskStatus(e))).toList();
  final lateTasks = openTasks.where((e) => e.due != null && e.due!.compareTo(today) < 0).length;
  final open = openPending(pending);
  final money = moneyLeft(latest, month);
  String? bad(int n) => n > 0 ? 'bad' : null;
  bool done(Entry e) => taskStatus(e) == 'done';
  String changed(Entry e) => localDay(DateTime.parse(e.created).toLocal());
  int sum(Iterable<Entry> es) => es.fold(0, (s, e) => s + (e.amount ?? 0));
  Num n(String label, num? value, String show, String note, [String? tone]) => (label: label, value: value, show: show, note: note, tone: tone);
  Num spent() {
    final vs = againstLastMonth(latest, now);
    return n('Spent this month', money.spent, 'rupees', vs?.words ?? 'nothing to compare with yet', vs == null ? null : (vs.more ? 'bad' : 'good'));
  }

  switch (tab) {
    case 'home':
      final spends = latest.where((e) => e.kind == 'spend' && e.day == today).toList();
      return [
        n('Tasks due today', openTasks.where((e) => (e.due ?? e.day) == today).length, 'number', '${_count(openTasks.length, 'task')} open'),
        n('Late tasks', lateTasks, 'number', lateTasks > 0 ? 'past their day' : 'nothing late', bad(lateTasks)),
        n('Spent today', sum(spends), 'rupees', _count(spends.length, 'spend')),
        n('Budget left', money.left, 'rupees', money.left == null ? 'no monthly budget' : 'this month', (money.left ?? 0) < 0 ? 'bad' : null),
      ];
    case 'money':
      final got = latest.where((e) => e.kind == 'received' && e.day.startsWith('$month-')).toList();
      final o = owed(pending);
      Num side(String label, int value, String which) {
        final mine = open.where((p) => p.side == which && p.amount != null).toList();
        final late = mine.where((p) => p.lateOn(today)).length;
        return n(label, value, 'rupees', late > 0 ? '$late late' : _count(mine.length, 'open item'), bad(late));
      }
      return [
        spent(),
        n('Earned this month', sum(got), 'rupees', _count(got.length, 'time')),
        side('Others owe you', o.theirs, 'theirs'),
        side('You owe', o.mine, 'mine'),
      ];
    case 'projects':
      final live = projects.where((p) => p.status != 'done' && p.status != 'cancelled').toList();
      final behind = live.where((p) => p.status == 'active' && p.behind(now)).length;
      final blocked = live.where((p) => p.status == 'blocked').length;
      return [
        n('Open projects', live.length, 'number', '${live.where((p) => p.status == 'active').length} in progress'),
        n('Behind plan', behind, 'number', behind > 0 ? 'less done than expected' : 'all on time', bad(behind)),
        n('Blocked projects', blocked, 'number', blocked > 0 ? 'waiting on something' : 'none waiting', bad(blocked)),
        n('Finished projects', projects.where((p) => p.status == 'done').length, 'number', 'in all'),
      ];
    case 'people':
      final due = people.where((p) => dueForContact(p, contacts, now)).length;
      final owing = open.where((p) => p.side == 'theirs' && p.amount != null && p.personId != null).toList();
      return [
        n('People you keep', people.length, 'number', '${people.where((p) => p.ratingShown != null).length} rated'),
        n('Due for a call', due, 'number', due > 0 ? 'longer than you wanted' : 'all in touch', bad(due)),
        n('Rated 4 to 10', people.where((p) => (p.ratingShown ?? 0) >= 4).length, 'number', 'be careful with them'),
        n('They owe you', owing.fold<int>(0, (s, p) => s + p.left), 'rupees', _count({for (final p in owing) p.personId}.length, 'person', 'people')),
      ];
    case 'health':
      final w = weekSummary(health, now);
      final sleep = targets['sleepHours'], steps = targets['stepsPerDay'], workouts = targets['workouts'];
      final weights = counting(health).where((l) => l.kind == 'weight').toList()..sort((a, b) => a.day.compareTo(b.day) != 0 ? a.day.compareTo(b.day) : a.created.compareTo(b.created));
      Num of(String label, num? value, String show, num? target, String words) =>
          n(label, value, show, target == null ? 'no target set' : 'target ${groupDigits(target.floor())}${target % 1 == 0 ? '' : '$target'.substring('$target'.indexOf('.'))}$words', target == null || value == null ? null : (value >= target ? 'good' : 'bad'));
      return [
        of('Steps a day', w.stepsPerDay, 'number', steps, ''),
        // The week is not over: fewer workouts than the target is not bad yet.
        n('Workouts this week', w.workouts, 'number', workouts == null ? 'no target set' : 'target ${_short(workouts)} a week', workouts != null && w.workouts >= workouts ? 'good' : null),
        of('Sleep a night', w.sleepAverage, 'hours', sleep, ' h'),
        n('Weight now', weights.lastOrNull?.value, 'kg', weights.isEmpty ? 'not logged yet' : 'the last one logged'),
      ];
    case 'reports':
      final need = necessity(latest, month);
      final total = need.needed + need.notNeeded + need.unanswered;
      final evenings = latestOf(reviews).where((r) => r.period == 'evening' && r.key.startsWith('$month-')).toList();
      return [
        spent(),
        n('Was necessary', total == 0 ? null : (need.needed * 100 / total).round(), 'percent', "of this month's spending"),
        n('Evening reviews held', evenings.where((r) => r.status == 'done').length, 'number', '${evenings.where((r) => r.status == 'absent').length} absent'),
        n('Tasks finished', tasks.where((e) => done(e) && changed(e).startsWith(month)).length, 'number', 'this month'),
      ];
    case 'tasks':
      final start = weekOf(now).start;
      final blocked = openTasks.where((e) => taskStatus(e) == 'blocked').length;
      return [
        n('Open tasks', openTasks.length, 'number', '${_count(openTasks.where((e) => taskStatus(e) == 'progress').length, 'task')} in progress'),
        n('Blocked tasks', blocked, 'number', blocked > 0 ? 'waiting on something' : 'none waiting', bad(blocked)),
        n('Done this week', tasks.where((e) => done(e) && changed(e).compareTo(start) >= 0).length, 'number', 'since Monday'),
        n('Late tasks', lateTasks, 'number', lateTasks > 0 ? 'past their day' : 'nothing late', bad(lateTasks)),
      ];
  }
  return const [];
}
