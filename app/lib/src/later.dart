// "Later" on something that waits (owner 2026-12-17, D17 and D3): it leaves the lists until that day.
// Kept on this phone only, as record ids and days; nothing that can be read. Website: later.ts.

import 'dart:convert';

import 'board.dart';

/// Key of the item, and the day it comes back.
typedef Later = Map<String, String>;
const laterChoices = [(1, 'Tomorrow'), (3, 'In 3 days'), (7, 'In a week')];

final _day = RegExp(r'^\d{4}-\d{2}-\d{2}$');

Later readLater(String? text) {
  try {
    final v = jsonDecode(text ?? '{}');
    return v is Map ? {for (final e in v.entries) if (e.value is String && _day.hasMatch(e.value as String)) '${e.key}': e.value as String} : {};
  } on FormatException {
    return {};
  }
}

bool isLater(Later later, String key, DateTime now) => (later[key] ?? '').compareTo(localDay(now)) > 0;

/// Put off for [days]; 0 brings it back. Days that have passed are dropped.
Later putOff(Later later, String key, int days, DateTime now) => {
      for (final e in later.entries)
        if (e.key != key && isLater(later, e.key, now)) e.key: e.value,
      if (days > 0) key: localDay(DateTime(now.year, now.month, now.day + days)),
    };
