// The lock time setting (owner, 2026-12-17): 0, 3, 5, 10, 15, 30, 60 minutes or never; 5 by default.

import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/app_state.dart';
import 'package:prfc_app/src/autolock.dart';

import 'app_flow_test.dart' show ListReminders, MemoryPhoneStore;

void main() {
  test('choices, labels, and what is kept on the phone', () {
    expect(lockChoices, [0, 3, 5, 10, 15, 30, 60, null]);
    expect(lockChoices.map(lockChoiceLabel), [
      'At once when I leave the app', '3 minutes', '5 minutes', '10 minutes', '15 minutes', '30 minutes', '1 hour', 'Never',
    ]);
    for (final m in lockChoices) {
      expect(parseLockMinutes(encodeLockMinutes(m)), m);
    }
    expect(parseLockMinutes(null), 5);
    expect(parseLockMinutes('7'), 5);
    expect(parseLockMinutes('junk'), 5);
  });

  test('5 minutes: no lock before 5:00; a touch at 4:59 gives a fresh 5 minutes', () {
    fakeAsync((t) {
      var locks = 0;
      final a = AutoLock(lock: () => locks++, minutes: 5, clock: () => t.getClock(DateTime(2026)).now());
      a.used();
      t.elapse(const Duration(minutes: 4, seconds: 59));
      expect(locks, 0);
      a.used(); // touch at 4:59
      t.elapse(const Duration(minutes: 4, seconds: 59));
      expect(locks, 0);
      t.elapse(const Duration(seconds: 1));
      expect(locks, 1);
    });
  });

  test('leaving the app does not lock at once; coming back after the time does', () {
    fakeAsync((t) {
      var locks = 0;
      var now = DateTime(2026);
      final a = AutoLock(lock: () => locks++, minutes: 5, clock: () => now);
      a.used();
      a.away();
      expect(locks, 0);
      now = now.add(const Duration(minutes: 4, seconds: 59));
      a.back();
      expect(locks, 0, reason: 'back at 4:59 stays open');
      a.used();
      a.away();
      now = now.add(const Duration(minutes: 5)); // the phone slept; the timer did not run
      a.back();
      expect(locks, 1);
    });
  });

  test('0 minutes locks on leaving, not while in use; never does not lock at all', () {
    fakeAsync((t) {
      var locks = 0;
      var now = DateTime(2026);
      final zero = AutoLock(lock: () => locks++, minutes: 0, clock: () => now);
      zero.used();
      t.elapse(const Duration(hours: 1));
      expect(locks, 0);
      zero.away();
      expect(locks, 1);

      locks = 0;
      final never = AutoLock(lock: () => locks++, minutes: null, clock: () => now);
      never.used();
      never.away();
      t.elapse(const Duration(days: 1));
      now = now.add(const Duration(days: 1));
      never.back();
      expect(locks, 0);
    });
  });

  test('changing the setting starts the new time from now', () {
    fakeAsync((t) {
      var locks = 0;
      final a = AutoLock(lock: () => locks++, minutes: 5, clock: () => t.getClock(DateTime(2026)).now());
      a.used();
      t.elapse(const Duration(minutes: 4));
      a.minutes = 15;
      t.elapse(const Duration(minutes: 14, seconds: 59));
      expect(locks, 0);
      t.elapse(const Duration(seconds: 1));
      expect(locks, 1);
      a.stop();
    });
  });

  test('the chosen time is kept on this phone and read back when the app starts', () async {
    final kept = MemorySettings();
    final s = AppState(store: MemoryPhoneStore(), reminders: ListReminders(), settings: kept);
    await s.start();
    expect(s.lockMinutes, 5, reason: 'nothing chosen yet: 5 minutes');
    await s.setLockMinutes(30);
    await s.setLockMinutes(null);
    final again = AppState(store: MemoryPhoneStore(), reminders: ListReminders(), settings: kept);
    await again.start();
    expect(again.lockMinutes, isNull, reason: '"Never" survives a restart');
  });
}
