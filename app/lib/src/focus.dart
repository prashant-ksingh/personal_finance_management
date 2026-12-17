// Focus (owner 2026-12-17, D7): one task, one clock. Kept on this phone only: the task's id and when
// it began. The same rules as web/src/focus.ts.

import 'dart:convert';

const focusMinutes = [10, 25, 50];
typedef Focus = ({String taskId, DateTime start, int minutes});

Focus? readFocus(String? text) {
  try {
    final v = jsonDecode(text ?? 'null');
    if (v is! Map || v['taskId'] is! String || v['minutes'] is! int || v['start'] is! String) return null;
    final start = DateTime.tryParse(v['start'] as String), m = v['minutes'] as int;
    return start == null || m < 1 || m > 600 ? null : (taskId: v['taskId'] as String, start: start, minutes: m);
  } on FormatException {
    return null;
  }
}

String writeFocus(Focus? f) => jsonEncode(f == null ? null : {'taskId': f.taskId, 'start': f.start.toIso8601String(), 'minutes': f.minutes});
DateTime focusEnd(Focus f) => f.start.add(Duration(minutes: f.minutes));

/// Seconds left; 0 when the time is up.
int secondsLeft(Focus f, DateTime now) {
  final ms = focusEnd(f).difference(now).inMilliseconds;
  return ms <= 0 ? 0 : (ms / 1000).ceil();
}

String clockWords(int s) => '${s ~/ 60}:${'${s % 60}'.padLeft(2, '0')}';
