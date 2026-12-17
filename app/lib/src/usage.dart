// Screen time (owner, 2026-12-17): counted only after the owner turns it on in Profile. Each
// finished day becomes one sealed record; today is shown live and not kept. The same JSON and the
// same rules as the website (web/src/usage.ts); both run the cases in web/src/usage-cases.json.

import 'board.dart';
import 'model.dart';

const healthReads = ['steps', 'sleep', 'heart'];
const _maxApps = 30, _maxName = 60;
final _dayRe = RegExp(r'^\d{4}-\d{2}-\d{2}$');
bool _str(Object? v, int max) => v is String && v.trim().isNotEmpty && v.length <= max;
bool _whole(Object? v, int min, int max) => v is int && v >= min && v <= max;

typedef AppMinutes = ({String app, String name, int minutes});
typedef AppName = ({String app, String name});

bool _isApp(Object? a) => a is Map && _str(a['app'], 200) && _str(a['name'], 100);

class UsageDay {
  const UsageDay({required this.day, required this.minutes, this.pickups, required this.apps});
  final String day;
  final int minutes;

  /// How often the phone was unlocked, when Android says.
  final int? pickups;

  /// Most used first.
  final List<AppMinutes> apps;
}

/// One finished day on one phone. Never changed afterwards.
class Usage extends Rec {
  Usage(super.m);
  String get phone => m['phone'] as String;
  String get day => m['day'] as String;
  int get minutes => m['minutes'] as int;
  int? get pickups => m['pickups'] as int?;
  List<AppMinutes> get apps => [for (final a in (m['apps'] as List).cast<Map>()) (app: a['app'] as String, name: a['name'] as String, minutes: a['minutes'] as int)];

  static bool valid(Json v, int version) =>
      version == 1 && _str(v['phone'], 100) && v['day'] is String && _dayRe.hasMatch(v['day'] as String) && _whole(v['minutes'], 0, 1500) && (v['pickups'] == null || _whole(v['pickups'], 0, 10000)) &&
      v['apps'] is List && (v['apps'] as List).length <= _maxApps && (v['apps'] as List).every((a) => _isApp(a) && _whole((a as Map)['minutes'], 1, 1500));

  /// The 30 most used apps are named; the total counts them all.
  static Usage fresh(UsageDay d, String phone, DateTime now, String id) => Usage({
        'type': 'usage', 'id': id, 'version': 1, 'created': isoOf(now), 'phone': phone, 'day': d.day, 'minutes': d.minutes, 'pickups': ?d.pickups,
        'apps': [for (final a in d.apps.where((a) => a.minutes > 0).take(_maxApps)) {'app': a.app, 'name': _cut(a.name.trim().isEmpty ? a.app : a.name.trim(), 100), 'minutes': a.minutes}],
      });
}

String _cut(String v, int max) => v.length > max ? v.substring(0, max) : v;

/// A limit for a group of apps, or for the whole phone when the group is empty.
class UsageLimit extends Rec {
  UsageLimit(super.m);
  String get name => m['name'] as String;
  List<AppName> get apps => [for (final a in (m['apps'] as List).cast<Map>()) (app: a['app'] as String, name: a['name'] as String)];
  int get minutes => m['minutes'] as int;
  String get status => m['status'] as String;

  static bool valid(Json v) =>
      _str(v['name'], _maxName) && _whole(v['minutes'], 1, 1440) && (v['status'] == 'active' || v['status'] == 'removed') && v['apps'] is List && (v['apps'] as List).length <= _maxApps && (v['apps'] as List).every(_isApp);

  static Json _fields(String name, List<AppName> apps, int? minutes) {
    final n = name.trim();
    if (n.isEmpty) throw ArgumentError('Name the limit, like Social media.');
    if (n.length > _maxName) throw ArgumentError('Keep the name under $_maxName letters.');
    if (minutes == null || minutes < 1 || minutes > 1440) throw ArgumentError('Write the minutes for a day, 1 to 1,440.');
    if (apps.length > _maxApps) throw ArgumentError('Pick $_maxApps apps at most.');
    return {'name': n, 'apps': [for (final a in apps) {'app': a.app, 'name': a.name}], 'minutes': minutes};
  }

  static UsageLimit fresh({required String name, required List<AppName> apps, required int? minutes, required DateTime now, required String id}) =>
      UsageLimit({'type': 'usageLimit', 'id': id, 'version': 1, 'created': isoOf(now), ..._fields(name, apps, minutes), 'status': 'active'});
  UsageLimit changed(DateTime now, {required String name, required List<AppName> apps, required int? minutes}) => UsageLimit(bump(now, _fields(name, apps, minutes)));
  UsageLimit takenOff(DateTime now) => UsageLimit(bump(now, {'status': 'removed'}));
}

/// What this phone may read. Kept in the board, sealed, so the decoy board has its own (nothing).
class PhoneSetup extends Rec {
  PhoneSetup(super.m);
  String get phone => m['phone'] as String;
  bool get screenTime => m['screenTime'] as bool;
  List<String> get health => (m['health'] as List).cast<String>();
  static bool valid(Json v) =>
      _str(v['phone'], 100) && v['screenTime'] is bool && v['health'] is List && (v['health'] as List).length <= healthReads.length && (v['health'] as List).every(healthReads.contains);
  static PhoneSetup fresh(String phone, DateTime now, String id) => PhoneSetup({'type': 'phone', 'id': id, 'version': 1, 'created': isoOf(now), 'phone': phone, 'screenTime': false, 'health': <String>[]});
  PhoneSetup changed(DateTime now, {bool? screenTime, Iterable<String>? health}) =>
      PhoneSetup(bump(now, {'screenTime': ?screenTime, if (health != null) 'health': [for (final h in healthReads) if (health.contains(h)) h]}));
}

Rec? decodeUsage(Json v, int version) => switch (v['type']) {
      'usage' => Usage.valid(v, version) ? Usage(v) : null,
      'usageLimit' => UsageLimit.valid(v) ? UsageLimit(v) : null,
      'phone' => PhoneSetup.valid(v) ? PhoneSetup(v) : null,
      _ => null,
    };

// ------------------------------------------------------------------ what Android says → days

enum UseKind { opened, left, screenOff, unlocked }

/// One line of Android's usage history; [app] only for opened and left.
typedef UseEvent = ({UseKind kind, String app, DateTime at});

/// Adds up how long each app was in front, for every day from [from] up to [until]. Time with the
/// screen off never counts; an app still open at [until] counts up to then. [skip]: the home
/// screen and Android's own parts. A day that began before the oldest event is left out, because
/// Android keeps only some days and half a day would look like little use.
List<UsageDay> usageFromEvents(List<UseEvent> events, {required DateTime from, required DateTime until, Map<String, String> names = const {}, Set<String> skip = const {}}) {
  if (events.isEmpty) return const [];
  final sorted = [...events]..sort((a, b) => a.at.compareTo(b.at));
  final seconds = <String, Map<String, int>>{};
  final unlocks = <String, int>{};
  String? app;
  DateTime? since;
  void close(DateTime at) {
    final a = app, s = since;
    app = since = null;
    if (a == null || s == null || skip.contains(a)) return;
    var start = s.isBefore(from) ? from : s;
    final end = at.isAfter(until) ? until : at;
    while (start.isBefore(end)) {
      final midnight = DateTime(start.year, start.month, start.day + 1);
      final stop = end.isBefore(midnight) ? end : midnight;
      final day = seconds.putIfAbsent(localDay(start), () => {});
      day[a] = (day[a] ?? 0) + stop.difference(start).inSeconds;
      start = stop;
    }
  }

  for (final e in sorted) {
    switch (e.kind) {
      case UseKind.opened:
        if (app == e.app) break;
        close(e.at);
        app = e.app;
        since = e.at;
      case UseKind.left:
        if (app == e.app) close(e.at);
      case UseKind.screenOff:
        close(e.at);
      case UseKind.unlocked:
        if (!e.at.isBefore(from) && e.at.isBefore(until)) unlocks[localDay(e.at)] = (unlocks[localDay(e.at)] ?? 0) + 1;
    }
  }
  close(until);

  final oldest = sorted.first.at;
  return [
    for (var d = DateTime(from.year, from.month, from.day); d.isBefore(until); d = DateTime(d.year, d.month, d.day + 1))
      if (!d.isBefore(oldest))
        () {
          final day = localDay(d), s = seconds[day] ?? const <String, int>{};
          final apps = [for (final e in s.entries) if (e.value >= 30) (app: e.key, name: names[e.key] ?? e.key, minutes: (e.value / 60).round())]..sort(_most);
          return UsageDay(day: day, minutes: (s.values.fold<int>(0, (a, b) => a + b) / 60).round(), pickups: unlocks[day] ?? 0, apps: apps);
        }(),
  ];
}

int _most(AppMinutes a, AppMinutes b) => b.minutes != a.minutes ? b.minutes.compareTo(a.minutes) : a.name.compareTo(b.name);

// ------------------------------------------------------------------ sums

/// "3 h 20 min", "45 min", "2 h".
String spent(int minutes) {
  final h = minutes ~/ 60, m = minutes % 60;
  return h > 0 && m > 0 ? '$h h $m min' : (h > 0 ? '$h h' : '$m min');
}

List<AppMinutes> _addApps(List<AppMinutes> a, List<AppMinutes> b) {
  final m = {for (final x in a) x.app: x};
  for (final x in b) {
    m[x.app] = (app: x.app, name: x.name, minutes: (m[x.app]?.minutes ?? 0) + x.minutes);
  }
  return m.values.toList()..sort(_most);
}

/// One entry per day, oldest first; two phones on one day are added up.
List<UsageDay> usageDays(Iterable<Usage> all) {
  final kept = <String, Usage>{};
  for (final u in all) {
    final k = '${u.day} ${u.phone}', seen = kept[k];
    if (seen == null || u.created.compareTo(seen.created) < 0) kept[k] = u;
  }
  final days = <String, UsageDay>{};
  for (final u in kept.values) {
    final d = days[u.day];
    days[u.day] = UsageDay(
      day: u.day,
      minutes: (d?.minutes ?? 0) + u.minutes,
      pickups: d?.pickups == null && u.pickups == null ? null : (d?.pickups ?? 0) + (u.pickups ?? 0),
      apps: _addApps(d?.apps ?? const [], u.apps),
    );
  }
  return days.values.toList()..sort((a, b) => a.day.compareTo(b.day));
}

String _back(String day, int n) {
  final p = day.split('-').map(int.parse).toList();
  return DateTime.utc(p[0], p[1], p[2] - n).toIso8601String().substring(0, 10);
}

int? _mean(List<int> v) => v.isEmpty ? null : (v.fold<int>(0, (s, x) => s + x) / v.length).round();

class UsageWeek {
  const UsageWeek({required this.days, this.average, this.before, this.change, this.pickups, required this.apps});

  /// The last 7 finished days, oldest first; null where nothing was read.
  final List<({String day, int? minutes})> days;

  /// A day, over the days that were read; and the same for the 7 days before.
  final int? average, before;

  /// Against the 7 days before, in percent.
  final int? change;
  final int? pickups;

  /// Minutes in these 7 days, most first.
  final List<AppMinutes> apps;
}

UsageWeek usageWeek(List<UsageDay> all, String today) {
  final by = {for (final d in all) d.day: d};
  List<String> span(int from) => [for (var i = 0; i < 7; i++) _back(today, from - i)];
  final read = [for (final d in span(7)) ?by[d]];
  final average = _mean([for (final d in read) d.minutes]);
  final before = _mean([for (final d in span(14)) ?by[d]?.minutes]);
  return UsageWeek(
    days: [for (final d in span(7)) (day: d, minutes: by[d]?.minutes)],
    average: average,
    before: before,
    change: average == null || before == null || before == 0 ? null : ((average - before) / before * 100 + .5).floor(), // half up, as on the website
    pickups: _mean([for (final d in read) ?d.pickups]),
    apps: read.fold(const [], (s, d) => _addApps(s, d.apps)),
  );
}

/// "12% less than the week before".
String changeWords(int? change) => change == null ? '' : (change == 0 ? 'The same as the week before' : '${change.abs()}% ${change < 0 ? 'less' : 'more'} than the week before');

// ------------------------------------------------------------------ limits

/// [state]: ok, near (from 80% of the limit) or over (only when it is passed).
typedef LimitDay = ({int used, String state, String words});

LimitDay limitDay(UsageLimit l, UsageDay d) {
  final ids = {for (final a in l.apps) a.app};
  final used = ids.isEmpty ? d.minutes : d.apps.where((a) => ids.contains(a.app)).fold<int>(0, (s, a) => s + a.minutes);
  final state = used > l.minutes ? 'over' : (used * 10 >= l.minutes * 8 ? 'near' : 'ok');
  return (used: used, state: state, words: state == 'over' ? '${spent(used - l.minutes)} over' : (used == l.minutes ? 'At the limit' : '${spent(l.minutes - used)} left'));
}

/// Of the last 7 finished days that were read, how many went over.
({int over, int read}) limitWeek(UsageLimit l, List<UsageDay> days, String today) {
  final read = days.where((d) => d.day.compareTo(today) < 0 && d.day.compareTo(_back(today, 7)) >= 0).toList();
  return (over: read.where((d) => limitDay(l, d).state == 'over').length, read: read.length);
}

List<UsageLimit> activeLimits(Iterable<UsageLimit> all) => latestOf(all).where((l) => l.status == 'active').toList()..sort((a, b) => a.name.compareTo(b.name));
