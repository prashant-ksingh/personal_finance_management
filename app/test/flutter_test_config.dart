import 'dart:async';

import 'package:prfc_app/src/parts.dart';

/// The tests check every part, also the ones the app hides at the moment; hiding has its own test.
Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  showPeople = true;
  await testMain();
}
