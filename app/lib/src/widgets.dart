// The cards on the phone's Today (owner 2026-12-17, D4): their order, and which are hidden.
// Kept on this phone. The same rules as web/src/widgets.ts, with the phone's own cards.

import 'dart:convert';

const todayCards = {
  'apps': 'Pages',
  'next': 'Next up',
  'needs': 'Needs you first',
  'tasks': "Today's tasks",
  'numbers': 'Numbers',
  'focus': 'Focus',
  'stickies': 'Stickies',
  'money': 'Money left this month',
  'flow': 'Income and expense',
  'schedule': 'Schedule',
  'people': 'Keep in touch',
  'notes': 'Notes today',
  'review': 'Evening review',
};

typedef WidgetPref = ({List<String> order, List<String> hidden});
const WidgetPref noPref = (order: [], hidden: []);

/// Every card in his order; one he never placed keeps its usual place at the end.
List<String> arrange(Iterable<String> all, WidgetPref pref) => {...pref.order.where(all.contains), ...all}.toList();

List<String> moveCard(List<String> order, String key, int by) {
  final i = order.indexOf(key), j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return order;
  final next = [...order];
  next[i] = order[j];
  next[j] = order[i];
  return next;
}

WidgetPref readPref(String? text) {
  List<String> words(Object? x) => x is List ? x.whereType<String>().toList() : [];
  try {
    final v = jsonDecode(text ?? 'null');
    return v is Map ? (order: words(v['order']), hidden: words(v['hidden'])) : noPref;
  } on FormatException {
    return noPref;
  }
}

String writePref(WidgetPref p) => jsonEncode({'order': p.order, 'hidden': p.hidden});
