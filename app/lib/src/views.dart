// Saved views of the task board (owner 2026-12-17, D8): a name for a set of filters. Kept on this phone.
// The same rules as web/src/views.ts.

import 'dart:convert';

import 'tasks.dart';

const maxViews = 8, maxViewName = 30;

/// An empty [label] or [priority]: any. [status]: 'all' or one column.
typedef TaskView = ({String name, String area, String label, String priority, String status});

List<TaskView> readViews(String? text) {
  try {
    final all = jsonDecode(text ?? '[]');
    if (all is! List) return [];
    return [
      for (final v in all)
        if (v is Map &&
            v['name'] is String && (v['name'] as String).isNotEmpty && (v['name'] as String).length <= maxViewName &&
            const ['all', 'professional', 'personal'].contains(v['area']) &&
            v['label'] is String &&
            (v['priority'] == '' || priorities.contains(v['priority'])) &&
            (v['status'] == 'all' || taskStatuses.contains(v['status'])))
          (name: v['name'] as String, area: v['area'] as String, label: v['label'] as String, priority: v['priority'] as String, status: v['status'] as String),
    ].take(maxViews).toList();
  } on FormatException {
    return [];
  }
}

String writeViews(List<TaskView> all) => jsonEncode([for (final v in all) {'name': v.name, 'area': v.area, 'label': v.label, 'priority': v.priority, 'status': v.status}]);

/// The same name again replaces the old one.
List<TaskView> addView(List<TaskView> all, TaskView v) {
  final name = v.name.trim();
  if (name.isEmpty || name.length > maxViewName) throw ArgumentError('Give the view a name of 1 to $maxViewName letters.');
  final rest = all.where((x) => x.name.toLowerCase() != name.toLowerCase()).toList();
  if (rest.length >= maxViews) throw ArgumentError('At most $maxViews views. Take one away first.');
  return [...rest, (name: name, area: v.area, label: v.label, priority: v.priority, status: v.status)];
}
