// Steps, sleep and heart rate read from Health Connect become one number a day in the health log,
// marked as read by the phone. Pure functions; reading is in phone_meter.dart.

import 'board.dart';
import 'model.dart';

/// What PRFC may read → the kind of health log it becomes.
const healthKindOf = {'steps': 'walk', 'sleep': 'sleep', 'heart': 'heart'};
const healthReadLabel = {'steps': 'Steps', 'sleep': 'Sleep', 'heart': 'Heart rate'};
const healthReadWhy = {
  'steps': 'So your steps are in your week without typing them.',
  'sleep': 'So your nights are in your week without typing them.',
  'heart': 'So you can see the day\'s average, lowest and highest beats a minute.',
};

typedef HealthRead = ({
  List<({String day, int count})> steps,
  List<({DateTime from, DateTime until})> sleep,
  List<({String day, int average, int low, int high})> heart,
});
const noHealth = (steps: <({String day, int count})>[], sleep: <({DateTime from, DateTime until})>[], heart: <({String day, int average, int low, int high})>[]);

/// Hours asleep for each day woken up on, in quarters. Two apps that saw the same night are not
/// added up; a nap is.
Map<String, double> nights(List<({DateTime from, DateTime until})> sleep) {
  final sorted = [for (final s in sleep) if (s.until.isAfter(s.from)) s]..sort((a, b) => a.from.compareTo(b.from));
  final whole = <({DateTime from, DateTime until})>[];
  for (final s in sorted) {
    if (whole.isEmpty || s.from.isAfter(whole.last.until)) {
      whole.add(s);
    } else if (s.until.isAfter(whole.last.until)) {
      whole.last = (from: whole.last.from, until: s.until);
    }
  }
  final minutes = <String, int>{};
  for (final s in whole) {
    final day = localDay(s.until);
    minutes[day] = (minutes[day] ?? 0) + s.until.difference(s.from).inMinutes;
  }
  return minutes.map((d, m) => MapEntry(d, (m / 15).round() / 4));
}

/// The logs to add for the finished days from [first]: one a kind and day, never twice, and never
/// again after the owner took one back ([before] holds every version). Numbers that cannot be
/// right are left out.
List<HealthLog> healthLogsFrom(HealthRead r, Iterable<HealthLog> before, {required String first, required DateTime now, required String Function() id}) {
  final today = localDay(now), have = {for (final l in before) if (l.fromPhone) '${l.kind} ${l.day}'};
  final out = <HealthLog>[];
  void add(String kind, String day, num value, [String note = '']) {
    if (day.compareTo(today) >= 0 || day.compareTo(first) < 0 || !have.add('$kind $day')) return;
    try {
      out.add(HealthLog.fresh(kind: kind, day: day, value: value == value.roundToDouble() ? value.round() : value, note: note, fromPhone: true, now: now, id: id()));
    } on ArgumentError {
      return;
    }
  }

  for (final s in r.steps) {
    add('walk', s.day, s.count);
  }
  nights(r.sleep).forEach((day, hours) => add('sleep', day, hours));
  for (final h in r.heart) {
    add('heart', h.day, h.average, '${h.low} to ${h.high}');
  }
  return out;
}
