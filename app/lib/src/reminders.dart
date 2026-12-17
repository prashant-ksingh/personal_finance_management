// Local notifications for schedule items (decision 11): 10 minutes before and at the time.
// Nothing goes through a server. On the lock screen only "PRFC reminder" shows; the item's
// words appear once the phone itself is unlocked.

import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:timezone/data/latest.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import 'app_state.dart';
import 'board.dart';

class PhoneReminders implements Reminders {
  final _n = FlutterLocalNotificationsPlugin();
  bool _ready = false;
  bool _exact = false;

  /// Planned while still starting: sent as soon as it is ready, not lost.
  List<Alert>? _early;

  Future<void> init() async {
    tzdata.initializeTimeZones();
    try {
      final zone = await FlutterTimezone.getLocalTimezone();
      tz.setLocalLocation(tz.getLocation(zone.identifier));
    } catch (_) {
      tz.setLocalLocation(tz.getLocation('Asia/Kolkata'));
    }
    await _n.initialize(settings: const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher')));
    final android = _n.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    await android?.requestNotificationsPermission();
    _exact = await android?.canScheduleExactNotifications() ?? false;
    _ready = true;
    final early = _early;
    _early = null;
    if (early != null) await replaceAll(early);
  }

  static const _details = NotificationDetails(
    android: AndroidNotificationDetails(
      'schedule',
      'Schedule reminders',
      channelDescription: '10 minutes before and at the time of each schedule item',
      importance: Importance.high,
      priority: Priority.high,
      // Private: the lock screen shows that PRFC has a reminder, not its words.
      visibility: NotificationVisibility.private,
    ),
  );

  @override
  Future<void> replaceAll(List<Alert> alerts) async {
    if (!_ready) {
      _early = alerts;
      return;
    }
    await _n.cancelAll();
    for (final a in alerts.take(60)) {
      await _n.zonedSchedule(
        id: a.id,
        title: a.title,
        body: a.body,
        scheduledDate: tz.TZDateTime.from(a.at, tz.local),
        notificationDetails: _details,
        // Realme's battery saver turns "exact" into "within an hour"; only a clock alarm keeps its minute.
        androidScheduleMode: !_exact
            ? AndroidScheduleMode.inexactAllowWhileIdle
            : a.onTime
                ? AndroidScheduleMode.alarmClock
                : AndroidScheduleMode.exactAllowWhileIdle,
      );
    }
  }
}
