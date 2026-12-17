// The weekly sit-down: a week (or month) against its plan, and the summary the owner may pass to an AI.
// Same rules as the website (web/src/weekly.ts), kept together by web/src/weekly-cases.json. The
// summary holds counts and short lines made here, never a record's own words; names of people are
// left out unless the owner asks for them. Nothing is sent.

import 'board.dart';
import 'inbox.dart';
import 'life.dart';
import 'model.dart';
import 'tasks.dart';
import 'usage.dart';

const spanKinds = ['week', 'lastWeek', 'month'];
const spanLabel = {'week': 'This week', 'lastWeek': 'Last week', 'month': 'This month'};
const weeklyParts = ['money', 'food', 'health', 'screen', 'tasks', 'inbox'];
const weeklyPartLabel = {'money': 'Money', 'food': 'Food', 'health': 'Health', 'screen': 'Screen time', 'tasks': 'Tasks', 'inbox': 'Inbox'};

/// [to] is never after today; [full] also counts the days still to come.
typedef Span = ({String kind, String from, String to, int days, int full});

/// One measure against its plan, as a share of the plan (100 = exactly the plan).
typedef Gauge = ({String key, String label, int percent, String text, String? flag});
typedef WeekStat = ({String key, String title, String value, String sub});

class WeeklyData {
  const WeeklyData({this.entries = const [], this.limits = const [], this.people = const [], this.health = const [], this.targets = const {}, this.meals = const [], this.habits = const [], this.ticks = const [], this.usage = const [], this.usageLimits = const [], this.inbox = const []});

  /// Every version: they say when a task was done.
  final Iterable<Entry> entries;
  final Iterable<Limit> limits;

  /// Archived people too, so their names can be hidden.
  final Iterable<Person> people;
  final Iterable<HealthLog> health;
  final Map<String, num> targets;
  final Iterable<Meal> meals;
  final Iterable<Habit> habits;
  final Iterable<HabitTick> ticks;
  final List<UsageDay> usage;
  final List<UsageLimit> usageLimits;
  final List<({InboxItem item, String since})> inbox;
}

class Sitdown {
  const Sitdown(this.span, this.stats, this.goals, this.caps, this.lines);
  final Span span;
  final List<WeekStat> stats;

  /// [goals] are to be reached, [caps] to stay under.
  final List<Gauge> goals, caps;
  final Map<String, List<String>> lines;
}

const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const _months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
DateTime _at(String day) => DateTime.parse('${day}T12:00:00');
DateTime _utc(String day) => DateTime.parse('${day}T00:00:00Z');
int _between(String a, String b) => _utc(b).difference(_utc(a)).inDays;
String _plus(String day, int k) => _utc(day).add(Duration(days: k)).toIso8601String().substring(0, 10);
String _short(String day) => '${_at(day).day} ${_months[_at(day).month - 1].substring(0, 3)}';
String _dayOf(String iso) => localDay(DateTime.parse(iso).toLocal());
int _share(num v, num plan) => (v / plan * 100).round();
String _dayCount(int k) => '$k ${k == 1 ? 'day' : 'days'}';
int _total(Iterable<Entry> list) => list.fold(0, (s, e) => s + (e.amount ?? 0));
num _sum(Iterable<num> v) => v.fold(0, (s, x) => s + x);

Span spanOf(String kind, DateTime now) {
  final today = localDay(now);
  Span made(String from, String end) {
    final to = end.compareTo(today) < 0 ? end : today;
    return (kind: kind, from: from, to: to, days: _between(from, to) + 1, full: _between(from, end) + 1);
  }

  if (kind == 'month') return made('${today.substring(0, 7)}-01', localDay(DateTime(now.year, now.month + 1, 0, 12)));
  final w = weekOf(kind == 'week' ? now : DateTime(now.year, now.month, now.day - 7, 12));
  return made(w.start, w.end);
}

/// "Mon 14 Dec to Thu 17 Dec 2026".
String spanWords(Span s) {
  String word(String d) => '${_days[_at(d).weekday - 1]} ${_short(d)}';
  final year = s.to.substring(0, 4);
  return s.from == s.to ? '${word(s.to)} $year' : '${word(s.from)} to ${word(s.to)} $year';
}

/// [say] is given every word the owner typed (names of limits and people) before it is shown.
Sitdown sitdown(WeeklyData d, String kind, DateTime now, {String Function(String words)? say}) {
  final hide = say ?? (String w) => w;
  final span = spanOf(kind, now), today = localDay(now);
  bool within(String day) => day.compareTo(span.from) >= 0 && day.compareTo(span.to) <= 0;
  final lines = {for (final p in weeklyParts) p: <String>[]};
  final goals = <Gauge>[], caps = <Gauge>[];
  void goal(String key, String label, num value, num plan, String text, {bool stillOpen = false}) =>
      goals.add((key: key, label: label, percent: _share(value, plan), text: '$label: $text', flag: value < plan && !stillOpen ? 'Short' : null));
  void cap(String key, String label, num value, num plan, String text) =>
      caps.add((key: key, label: label, percent: _share(value, plan), text: '$label: $text', flag: value > plan ? 'Over' : null));

  // Money. Budgets and limits are for a month, so they are read for the month the span ends in.
  final money = lines['money']!;
  final entries = latestVersions(d.entries);
  final spends = entries.where((e) => e.kind == 'spend' && within(e.day)).toList();
  final month = span.to.substring(0, 7), monthName = _months[int.parse(month.substring(5)) - 1];
  final spendWords = '${spends.length} ${spends.length == 1 ? 'spend' : 'spends'}';
  money.add(spends.isEmpty ? 'Nothing spent.' : 'Spent: ${formatRupees(_total(spends))} in $spendWords.');
  final needless = _total(spends.where((e) => e.necessary == false)), unasked = _total(spends.where((e) => e.necessary == null));
  if (needless > 0) money.add('Marked not necessary: ${formatRupees(needless)}.');
  if (unasked > 0) money.add('Not answered yet, needed or not: ${formatRupees(unasked)}.');
  String against(int v, int plan) => '${formatRupees(v)} of ${formatRupees(plan)} in $monthName${v > plan ? ', over by ${formatRupees(v - plan)}' : ''}';
  final purse = moneyLeft(d.entries, month);
  if ((purse.budget ?? 0) > 0) {
    final words = against(purse.spent, purse.budget!);
    money.add('Budget: $words.');
    cap('budget', 'Budget', purse.spent, purse.budget!, words);
  } else {
    money.add('No monthly budget is set.');
  }
  final limits = currentLimits(d.limits);
  for (final c in categories) {
    final plan = limits[c];
    if (plan == null) continue;
    final used = _total(entries.where((e) => e.kind == 'spend' && e.day.startsWith('$month-') && (e.category ?? 'other') == c));
    final words = against(used, plan);
    money.add('${categoryLabel[c]} limit: $words.');
    cap('money-$c', categoryLabel[c]!, used, plan, words);
  }
  final given = [for (final p in latestOf(d.people)) (p: p, gave: _total(spends.where((e) => e.personId == p.id)))]..removeWhere((x) => x.gave <= 0);
  given.sort((a, b) => a.gave != b.gave ? b.gave.compareTo(a.gave) : a.p.created.compareTo(b.p.created));
  for (final x in given.take(5)) {
    money.add('Given to ${hide(x.p.name)}: ${formatRupees(x.gave)}.');
  }

  // Food.
  final food = lines['food']!;
  final meals = latestOf(d.meals).where((m) => !m.removed && within(m.day)).toList();
  ({int mean, int days})? perDay(num? Function(Meal) pick) {
    final by = <String, num>{};
    for (final m in meals) {
      final v = pick(m);
      if (v != null) by[m.day] = (by[m.day] ?? 0) + v;
    }
    return by.isEmpty ? null : (mean: (_sum(by.values) / by.length).round(), days: by.length);
  }

  food.add(meals.isEmpty ? 'No meals written down.' : 'Meals written down on ${{for (final m in meals) m.day}.length} of ${_dayCount(span.days)}.');
  final protein = perDay((m) => m.protein), kcal = perDay((m) => m.kcal);
  if (protein != null) {
    final plan = d.targets['proteinG'] ?? proteinGoalG;
    final words = '${nice(protein.mean)} g a day, goal ${nice(plan)} g (${_dayCount(protein.days)} counted)';
    food.add('Protein: $words.');
    goal('protein', 'Protein', protein.mean, plan, words);
  }
  if (kcal != null) food.add('Calories: ${nice(kcal.mean)} kcal a day (${_dayCount(kcal.days)} counted).');

  // Health.
  final health = lines['health']!;
  final logs = counting(d.health).where((l) => within(l.day)).toList();
  List<HealthLog> ofKind(String k) => logs.where((l) => l.kind == k).toList();
  final done = ofKind('workout').length;
  if (d.targets['workouts'] case final t?) {
    final plan = (t * span.full / 7).round().clamp(1, 1 << 31), open = span.days < span.full;
    final words = '${nice(done)} of ${nice(plan)}${done < plan && open ? ', ${nice(plan - done)} to go' : ''}';
    health.add('Workouts: $words.');
    goal('workouts', 'Workouts', done, plan, words, stillOpen: open);
  } else if (done > 0) {
    health.add('Workouts: ${nice(done)}.');
  }
  final walked = _sum(ofKind('walk').map((l) => l.value)), stepGoal = d.targets['stepsPerDay'];
  if (walked > 0) {
    final mean = (walked / span.days).round();
    final words = '${nice(mean)} a day${stepGoal == null ? '' : ', goal ${nice(stepGoal)}'}';
    health.add('Steps: $words.');
    if (stepGoal != null) goal('steps', 'Steps', mean, stepGoal, words);
  } else if (stepGoal != null) {
    health.add('No steps counted.');
  }
  final sleep = ofKind('sleep');
  if (sleep.isNotEmpty) {
    final mean = (_sum(sleep.map((l) => l.value)) / sleep.length * 10).round() / 10, plan = d.targets['sleepHours'];
    final words = '${nice(mean)} hours a night${plan == null ? '' : ', goal ${nice(plan)}'} (${sleep.length} ${sleep.length == 1 ? 'night' : 'nights'} counted)';
    health.add('Sleep: $words.');
    if (plan != null) goal('sleep', 'Sleep', mean, plan, words);
  }
  final water = ofKind('water');
  if (water.isNotEmpty) {
    final on = {for (final l in water) l.day}.length, mean = (_sum(water.map((l) => l.value)) / on).round();
    final plan = d.targets['waterMl'] ?? waterGoalMl;
    final words = '${nice(mean)} ml a day, goal ${nice(plan)} ml (${_dayCount(on)} counted)';
    health.add('Water: $words.');
    goal('water', 'Water', mean, plan, words);
  }
  final kept = _habitsKept(d, span, today);
  if (kept.due > 0) {
    final words = 'kept ${kept.done} of ${kept.due} times';
    health.add('Habits: $words.');
    // Today is not over, so a tick still to come is not a miss.
    goal('habits', 'Habits', kept.done, kept.due, words, stillOpen: kept.missed == 0);
  }
  if (kept.slips > 0) health.add('Days without: ${kept.slips} ${kept.slips == 1 ? 'slip' : 'slips'}.');
  if (health.isEmpty) health.add('Nothing written down.');

  // Screen time: finished days only, as on the screen-time page.
  final screenLines = lines['screen']!;
  final read = d.usage.where((u) => within(u.day) && u.day.compareTo(today) < 0).toList();
  final screen = read.isEmpty ? null : (_sum(read.map((u) => u.minutes)) / read.length).round();
  screenLines.add(screen == null ? 'Nothing counted.' : 'Screen time: ${spent(screen)} a day (${_dayCount(read.length)} counted).');
  if (read.isNotEmpty) {
    for (final l in d.usageLimits) {
      final each = [for (final u in read) limitDay(l, u)];
      final mean = (_sum(each.map((x) => x.used)) / each.length).round();
      final words = '${spent(mean)} a day, limit ${spent(l.minutes)}, over on ${each.where((x) => x.state == 'over').length} of ${_dayCount(each.length)}';
      final name = hide(l.name);
      screenLines.add('$name: $words.');
      cap('screen-${l.id}', name, mean, l.minutes, words);
    }
  }

  // Tasks.
  final tasks = entries.where((e) => e.kind == 'task').toList();
  final ended = _doneOn(d.entries);
  final finished = tasks.where((e) => ended[e.id] != null && within(ended[e.id]!)).length;
  final open = tasks.where((e) => const ['todo', 'progress', 'blocked'].contains(taskStatus(e))).toList();
  final late = open.where((e) => (e.due ?? e.day).compareTo(today) < 0).length;
  lines['tasks']!.addAll(['Done: $finished.', 'Open now: ${open.length}${late > 0 ? ', $late past ${late == 1 ? 'its' : 'their'} day' : ''}.']);

  // Inbox, newest first.
  final came = d.inbox.where((i) => within(_dayOf(i.since))).toList();
  final waiting = d.inbox.where((i) => i.item.status == 'new').toList();
  lines['inbox']!.addAll([
    'Came in: ${came.length}${came.isEmpty ? '' : ', ${came.where((i) => i.item.status == 'used').length} of them used'}.',
    waiting.isEmpty ? 'Nothing is waiting.' : 'Not used yet: ${waiting.length}, the oldest from ${_short(_dayOf(waiting.last.since))}.',
  ]);

  return Sitdown(span, [
    (key: 'money', title: 'Spent', value: formatRupees(_total(spends)), sub: needless > 0 ? '${formatRupees(needless)} not necessary' : spendWords),
    (key: 'screen', title: 'Screen time a day', value: screen == null ? '—' : spent(screen), sub: screen == null ? 'Nothing counted' : '${_dayCount(read.length)} counted'),
    (key: 'tasks', title: 'Tasks done', value: '$finished', sub: '${open.length} open${late > 0 ? ', $late late' : ''}'),
    (key: 'inbox', title: 'Inbox, not used yet', value: '${waiting.length}', sub: '${came.length} came in'),
  ], goals, caps, lines);
}

/// The day each task now done was finished: the first version of its last unbroken run of "done".
Map<String, String> _doneOn(Iterable<Entry> all) {
  final by = <String, List<Entry>>{};
  for (final e in all) {
    if (e.kind == 'task') (by[e.id] ??= []).add(e);
  }
  final out = <String, String>{};
  for (final MapEntry(key: id, value: versions) in by.entries) {
    versions.sort((a, b) => b.version.compareTo(a.version));
    final run = versions.takeWhile((e) => taskStatus(e) == 'done');
    if (run.isNotEmpty) out[id] = _dayOf(run.last.created);
  }
  return out;
}

/// Active habits, day by day. A habit is due from its start; a challenge only while it runs.
({int done, int due, int missed, int slips}) _habitsKept(WeeklyData d, Span span, String today) {
  var done = 0, due = 0, missed = 0, slips = 0;
  for (final h in latestOf(d.habits)) {
    if (h.status != 'active') continue;
    final last = <String, HabitTick>{};
    for (final t in d.ticks) {
      if (t.habitId == h.id && (last[t.day]?.created ?? '').compareTo(t.created) <= 0) last[t.day] = t;
    }
    final end = h.mode == 'challenge' ? _plus(h.start, h.days! - 1) : span.to;
    final to = end.compareTo(span.to) < 0 ? end : span.to;
    for (var day = h.start.compareTo(span.from) > 0 ? h.start : span.from; day.compareTo(to) <= 0; day = _plus(day, 1)) {
      final t = last[day];
      if (h.mode == 'without') {
        if (t != null && !t.done) slips++;
        continue;
      }
      due++;
      if (t?.done ?? false) {
        done++;
      } else if (day.compareTo(today) < 0) {
        missed++;
      }
    }
  }
  return (done: done, due: due, missed: missed, slips: slips);
}

/// Full names become Person A, Person B… as in the website's export. A single word of a longer name
/// is hidden too.
String Function(String words) nameHider(Iterable<Person> people) {
  final list = latestOf(people)..sort((a, b) => a.created.compareTo(b.created));
  final full = {for (final (i, p) in list.indexed) p.name: i < 26 ? 'Person ${String.fromCharCode(65 + i)}' : 'Person ${i + 1}'};
  final parts = <String, String>{};
  for (final MapEntry(key: name, value: alias) in full.entries) {
    for (final word in name.split(RegExp(r'\s+'))) {
      if (word.length > 2) parts.putIfAbsent(word, () => alias);
    }
  }
  final all = {...parts, ...full};
  final names = all.keys.toList()..sort((a, b) => b.length.compareTo(a.length));
  return (words) => names.fold(words, (out, name) => out.replaceAll(RegExp('(?<![\\p{L}\\p{N}])${_escape(name)}(?![\\p{L}\\p{N}])', unicode: true, caseSensitive: false), all[name]!));
}

String _escape(String s) => s.replaceAllMapped(RegExp(r'[.*+?^${}()|[\]\\]'), (m) => '\\${m[0]}');

/// The whole text the owner sees, and copies or shares.
String summaryText(WeeklyData d, {required String kind, required Iterable<String> parts, required bool names, required DateTime now}) {
  final s = sitdown(d, kind, now, say: names ? null : nameHider(d.people));
  final open = s.span.days < s.span.full ? ', ${_dayCount(s.span.days)} of ${s.span.full} so far' : '';
  return '${[
    '${spanLabel[kind]}: ${spanWords(s.span)}$open',
    for (final p in weeklyParts)
      if (parts.contains(p)) '${weeklyPartLabel[p]}\n${s.lines[p]!.map((l) => '- $l').join('\n')}',
  ].join('\n\n')}\n';
}
