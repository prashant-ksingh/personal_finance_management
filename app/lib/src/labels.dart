// Labels on tasks (owner 2026-12-17, D20): several on one task, each with a colour the owner picks.
// The same rules as web/src/labels.ts.

import 'board.dart';
import 'model.dart';
import 'tasks.dart';

const labelColours = ['grey', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'];
const labelColourName = {'grey': 'Grey', 'red': 'Red', 'orange': 'Orange', 'yellow': 'Yellow', 'green': 'Green', 'teal': 'Teal', 'blue': 'Blue', 'purple': 'Purple'};

/// One record, like the planner: the same fixed UUID on every device.
const labelsId = '70f11e00-0000-4000-8000-000000000003';
const maxLabelsKept = 50;

typedef TaskLabel = ({String name, String colour});

class LabelBook extends Rec {
  LabelBook(super.m);
  List<TaskLabel> get list => [for (final l in m['list'] as List) (name: (l as Map)['name'] as String, colour: l['colour'] as String)];
  List<String> get names => [for (final l in list) l.name];
  String colourOf(String name) => list.where((l) => l.name == name).firstOrNull?.colour ?? 'grey';

  /// Offered until the owner changes the list.
  static final basic = LabelBook({
    'type': 'labels',
    'id': labelsId,
    'version': 0,
    'created': '',
    'list': [
      for (final (n, c) in [('Bank', 'blue'), ('Health', 'green'), ('Home', 'orange'), ('Clients', 'purple'), ('Papers', 'grey'), ('Family', 'red')]) {'name': n, 'colour': c},
    ],
  });

  static bool valid(Json v) {
    final list = v['list'];
    return v['id'] == labelsId &&
        list is List &&
        list.length <= maxLabelsKept &&
        list.every((l) => l is Map && l['name'] is String && (l['name'] as String).isNotEmpty && (l['name'] as String).length <= maxLabel && labelColours.contains(l['colour']));
  }

  /// The whole list at once: added, renamed, recoloured or taken out.
  LabelBook changed(DateTime now, List<TaskLabel> next) {
    final clean = [for (final l in next) (name: l.name.trim(), colour: l.colour)];
    if (clean.any((l) => l.name.isEmpty || l.name.length > maxLabel)) throw ArgumentError('A label is 1 to $maxLabel letters.');
    if ({for (final l in clean) l.name.toLowerCase()}.length < clean.length) throw ArgumentError('That label is there already.');
    if (clean.length > maxLabelsKept) throw ArgumentError('Up to $maxLabelsKept labels.');
    return LabelBook(bump(now, {'list': [for (final l in clean) {'name': l.name, 'colour': l.colour}]}));
  }
}

LabelBook currentLabels(Iterable<LabelBook> all) => all.fold(LabelBook.basic, (best, b) => b.version > best.version ? b : best);

/// The tasks that carry a renamed label, with its new name.
List<Entry> renamedTasks(Iterable<Entry> latest, Map<String, String> renames, DateTime now) => [
      for (final e in latest)
        if (e.kind == 'task' && e.allLabels.any(renames.containsKey)) updateTask(e, now, labels: {for (final l in e.allLabels) renames[l] ?? l}.toList()),
    ];
