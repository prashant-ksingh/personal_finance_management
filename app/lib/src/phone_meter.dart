// The phone's own counters: how long each app was open (Android's "Usage access"), and steps, sleep
// and heart rate (Health Connect). Read only while the board is open and only what the owner turned
// on; nothing is read in the background and nothing is ever written there.

import 'package:flutter/services.dart';

import 'phone_health.dart';
import 'usage.dart';

typedef UseRead = ({List<UseEvent> events, Map<String, String> names, Set<String> skip});

abstract class PhoneMeter {
  /// Android's "Usage access" is given to PRFC.
  Future<bool> usageAllowed();

  /// Android's own screen, where it is given and taken back.
  Future<void> openUsageSettings();
  Future<UseRead> usage(DateTime from, DateTime until);

  /// Health Connect here: ready, install (it must be installed or updated first) or none.
  Future<String> healthState();

  /// Opens its page in the app store; false when that cannot be.
  Future<bool> installHealth();

  /// Opens its own screen, where permissions are taken back.
  Future<bool> openHealthSettings();

  /// Which of steps, sleep and heart may be read now.
  Future<Set<String>> healthGranted();

  /// Shows Health Connect's question; returns what may be read after it.
  Future<Set<String>> askHealth(String kind);
  Future<HealthRead> health(DateTime from, DateTime until, Set<String> kinds);
}

class AndroidMeter implements PhoneMeter {
  static const _channel = MethodChannel('com.prfc.prfc_app/phone');
  static const _health = MethodChannel('com.prfc.prfc_app/health');

  @override
  Future<bool> usageAllowed() async => await _channel.invokeMethod<bool>('usageAllowed') ?? false;

  @override
  Future<void> openUsageSettings() => _channel.invokeMethod<void>('openUsageSettings');

  @override
  Future<UseRead> usage(DateTime from, DateTime until) async {
    final m = (await _channel.invokeMapMethod<String, Object?>('usage', [from.millisecondsSinceEpoch, until.millisecondsSinceEpoch]))!;
    final apps = (m['apps'] as List).cast<String>();
    final kinds = m['kinds'] as List, of = m['of'] as List, at = m['at'] as List;
    return (
      events: [
        for (var i = 0; i < at.length; i++)
          (kind: UseKind.values[kinds[i] as int], app: (of[i] as int) < 0 ? '' : apps[of[i] as int], at: DateTime.fromMillisecondsSinceEpoch(at[i] as int)),
      ],
      names: (m['names'] as Map).cast<String, String>(),
      skip: (m['skip'] as List).cast<String>().toSet(),
    );
  }

  @override
  Future<String> healthState() async => await _health.invokeMethod<String>('state') ?? 'none';
  @override
  Future<bool> installHealth() async => await _health.invokeMethod<bool>('install') ?? false;
  @override
  Future<bool> openHealthSettings() async => await _health.invokeMethod<bool>('settings') ?? false;
  @override
  Future<Set<String>> healthGranted() async => {...?await _health.invokeListMethod<String>('granted')};
  @override
  Future<Set<String>> askHealth(String kind) async => {...?await _health.invokeListMethod<String>('ask', {'kinds': [kind]})};

  @override
  Future<HealthRead> health(DateTime from, DateTime until, Set<String> kinds) async {
    final m = (await _health.invokeMapMethod<String, List<Object?>>('read', {'kinds': kinds.toList(), 'from': from.millisecondsSinceEpoch, 'until': until.millisecondsSinceEpoch}))!;
    DateTime at(Object? ms) => DateTime.fromMillisecondsSinceEpoch(ms as int);
    List<List<Object?>> of(String k) => (m[k] ?? const []).cast<List<Object?>>();
    return (
      steps: [for (final d in of('steps')) (day: d[0] as String, count: d[1] as int)],
      sleep: [for (final s in of('sleep')) (from: at(s[0]), until: at(s[1]))],
      heart: [for (final d in of('heart')) (day: d[0] as String, average: d[1] as int, low: d[2] as int, high: d[3] as int)],
    );
  }
}
