import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Reminders were planned but never shown (found on the phone, 2026-12-17): Android could not reach the
/// plugin's receivers, because the app had not declared them. Only a phone shows that, so this keeps the lines.
void main() {
  final manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
  for (final need in [
    'flutterlocalnotifications.ScheduledNotificationReceiver',
    'flutterlocalnotifications.ScheduledNotificationBootReceiver',
    'android.intent.action.BOOT_COMPLETED',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
    'android.permission.INTERNET',
  ]) {
    test('the app asks Android for $need', () => expect(manifest, contains('$need"')));
  }
}
