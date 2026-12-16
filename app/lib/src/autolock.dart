// Locks the board when the owner steps away, like a computer's screen lock (owner, 2026-12-17):
// after the chosen time without a touch (time spent in other apps counts), at once on leaving the
// app if the owner chose 0 minutes, never if he chose "Never". Every touch gives a fresh full time.

import 'dart:async';

/// Minutes before the board locks; null = never. The owner's list.
const lockChoices = <int?>[0, 3, 5, 10, 15, 30, 60, null];
const defaultLockMinutes = 5;

String lockChoiceLabel(int? m) => switch (m) {
      null => 'Never',
      0 => 'At once when I leave the app',
      60 => '1 hour',
      _ => '$m minutes',
    };

/// Kept as text on the phone: a number from the list, or "never". Anything else reads as 5.
int? parseLockMinutes(String? v) {
  if (v == null) return defaultLockMinutes;
  if (v.trim() == 'never') return null;
  final n = int.tryParse(v.trim());
  return n != null && lockChoices.contains(n) ? n : defaultLockMinutes;
}

String encodeLockMinutes(int? m) => m == null ? 'never' : '$m';

class AutoLock {
  AutoLock({required this.lock, int? minutes = defaultLockMinutes, DateTime Function()? clock})
      : _minutes = minutes,
        _now = clock ?? DateTime.now {
    _last = _now();
  }

  final void Function() lock;
  final DateTime Function() _now;
  int? _minutes;
  late DateTime _last;
  Timer? _timer;

  int? get minutes => _minutes;
  set minutes(int? m) {
    _minutes = m;
    used();
  }

  /// A touch, or the board just opened: a fresh full time.
  void used() {
    _last = _now();
    _timer?.cancel();
    final m = _minutes;
    if (m != null && m > 0) _timer = Timer(Duration(minutes: m), lock);
  }

  /// The app went to the background.
  void away() {
    if (_minutes == 0) lock();
  }

  /// The app came back. Timers may not run in the background; the clock is what counts.
  void back() {
    final m = _minutes;
    if (m != null && !_now().isBefore(_last.add(Duration(minutes: m)))) lock();
  }

  void stop() => _timer?.cancel();
}
