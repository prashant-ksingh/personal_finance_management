// The phone's own counters: how long each app was open (Android's "Usage access"). Read only
// while the board is open and only when the owner turned it on; nothing is read in the background.

import 'package:flutter/services.dart';

import 'usage.dart';

typedef UseRead = ({List<UseEvent> events, Map<String, String> names, Set<String> skip});

abstract class PhoneMeter {
  /// Android's "Usage access" is given to PRFC.
  Future<bool> usageAllowed();

  /// Android's own screen, where it is given and taken back.
  Future<void> openUsageSettings();
  Future<UseRead> usage(DateTime from, DateTime until);
}

class AndroidMeter implements PhoneMeter {
  static const _channel = MethodChannel('com.prfc.prfc_app/phone');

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
}
