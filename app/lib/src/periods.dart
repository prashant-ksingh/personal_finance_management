// Money by period (owner 2026-12-17, D35): any day, week, month or year, and income against expense.
// The same rules as web/src/periods.ts. Give the latest versions only.

import 'board.dart';

const spanLabel = {'day': 'Day', 'week': 'Week', 'month': 'Month', 'year': 'Year'};
const _months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/// Both days are inside.
typedef Period = ({String span, String from, String to, String label});
typedef Flow = ({int income, int spent});

// Noon, so that a change of the clocks never moves the day.
String _at(int y, int m, int d) => localDay(DateTime(y, m, d, 12));
List<int> _parts(String day) => day.split('-').map(int.parse).toList();
String _short(String day) => '${_parts(day)[2]} ${_months[_parts(day)[1] - 1].substring(0, 3)}';

/// The day, week (Monday to Sunday), month or year around this day.
Period periodOf(String span, String day) {
  final [y, m, d] = _parts(day);
  switch (span) {
    case 'day':
      return (span: span, from: day, to: day, label: '${_short(day)} $y');
    case 'week':
      final back = DateTime(y, m, d, 12).weekday - 1;
      final from = _at(y, m, d - back), to = _at(y, m, d - back + 6);
      return (span: span, from: from, to: to, label: '${_short(from)} – ${_short(to)} ${to.substring(0, 4)}');
    case 'month':
      return (span: span, from: _at(y, m, 1), to: _at(y, m + 1, 0), label: '${_months[m - 1]} $y');
    default:
      return (span: 'year', from: '$y-01-01', to: '$y-12-31', label: '$y');
  }
}

Period stepPeriod(Period p, int by) {
  final [y, m, d] = _parts(p.from);
  return periodOf(p.span, switch (p.span) { 'day' => _at(y, m, d + by), 'week' => _at(y, m, d + 7 * by), 'month' => _at(y, m + by, 1), _ => _at(y + by, 1, 1) });
}

bool within(Period p, String day) => day.compareTo(p.from) >= 0 && day.compareTo(p.to) <= 0;

/// Another length around the same days; around today when today is inside.
Period respan(Period p, String span, String today) => periodOf(span, within(p, today) ? today : p.from);

/// "this month" while it runs, otherwise null.
String? nowWords(Period p, String today) => within(p, today) ? (p.span == 'day' ? 'today' : 'this ${p.span}') : null;

/// Under a column of the tracker.
String tick(Period p) => switch (p.span) { 'month' => _months[_parts(p.from)[1] - 1].substring(0, 3), 'year' => p.label, 'day' => const ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][DateTime.parse(p.from).weekday - 1], _ => _short(p.from) };

Flow flowIn(Iterable<Entry> latest, Period p) {
  var income = 0, spent = 0;
  for (final e in latest) {
    if (!within(p, e.day)) continue;
    if (e.kind == 'received') income += e.amount ?? 0;
    if (e.kind == 'spend') spent += e.amount ?? 0;
  }
  return (income: income, spent: spent);
}

String leftWords(Flow f) => f.income >= f.spent ? '${formatRupees(f.income - f.spent)} left over' : '${formatRupees(f.spent - f.income)} more spent than came in';

/// The columns of the tracker: the latest ones, or those up to the chosen period when it is older.
List<Period> recentPeriods(Period p, String today) {
  final n = p.span == 'day' ? 7 : (p.span == 'year' ? 5 : 6);
  final last = periodOf(p.span, today);
  List<Period> upTo(Period end) => [for (var i = 1 - n; i <= 0; i++) stepPeriod(end, i)];
  final now = upTo(last);
  return p.from.compareTo(now.first.from) >= 0 && p.from.compareTo(last.from) <= 0 ? now : upTo(p);
}

/// Every period with money in it, the newest first.
List<(Period, Flow)> everyPeriod(Iterable<Entry> latest, String span) {
  final found = <String, (Period, Flow)>{};
  for (final e in latest) {
    if (e.kind != 'spend' && e.kind != 'received') continue;
    final p = periodOf(span, e.day), n = e.amount ?? 0;
    final f = found[p.from]?.$2 ?? (income: 0, spent: 0);
    found[p.from] = (p, e.kind == 'spend' ? (income: f.income, spent: f.spent + n) : (income: f.income + n, spent: f.spent));
  }
  return found.values.toList()..sort((a, b) => b.$1.from.compareTo(a.$1.from));
}

/// A bar for each day, or each month of a year; days still to come are left out.
List<({String key, String label, String text, int value})> spendBars(Iterable<Entry> latest, Period p, String today, {String? category}) {
  final all = latest.where((e) => e.kind == 'spend' && within(p, e.day) && (category == null || (e.category ?? 'other') == category)).toList();
  final year = p.span == 'year';
  final out = <({String key, String label, String text, int value})>[];
  for (var u = periodOf(year ? 'month' : 'day', p.from); u.from.compareTo(p.to) <= 0 && u.from.compareTo(today) <= 0; u = stepPeriod(u, 1)) {
    final sum = all.where((e) => within(u, e.day)).fold<int>(0, (s, e) => s + (e.amount ?? 0));
    final name = year ? tick(u) : _short(u.from);
    out.add((key: year ? u.from.substring(0, 7) : u.from, label: year ? name.substring(0, 1) : '${_parts(u.from)[2]}', text: '$name: ${formatRupees(sum)}', value: sum));
  }
  return out;
}
