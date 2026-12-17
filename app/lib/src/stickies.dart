// Stickies (owner 2026-12-17, D4): short coloured notes pinned to Today, sealed and synced like
// everything else. The same rules as web/src/stickies.ts.

import 'board.dart';
import 'model.dart';

const stickyColours = ['yellow', 'orange', 'green', 'blue', 'purple', 'grey'];
const maxSticky = 280;

String _clean(String text) {
  final t = text.trim();
  if (t.isEmpty || t.length > maxSticky) throw ArgumentError('A sticky is 1 to $maxSticky letters.');
  return t;
}

class Sticky extends Rec {
  Sticky(super.m);
  String get text => m['text'] as String;
  String get colour => m['colour'] as String;
  String get area => m['area'] as String;

  /// Taken down; kept in the record.
  bool get down => m['down'] == true;

  static bool valid(Json v) =>
      v['text'] is String && (v['text'] as String).isNotEmpty && (v['text'] as String).length <= maxSticky &&
      stickyColours.contains(v['colour']) && areas.contains(v['area']) && (v['down'] == null || v['down'] == true);

  static Sticky fresh({required String text, required String colour, required String area, required DateTime now, required String id}) =>
      Sticky({'type': 'sticky', 'id': id, 'version': 1, 'created': isoOf(now), 'text': _clean(text), 'colour': colour, 'area': area});

  Sticky changed(DateTime now, {String? text, String? colour, bool? down}) => Sticky(bump(now, {
        if (text != null) 'text': _clean(text),
        'colour': ?colour,
        if (down != null) 'down': down ? true : null,
      }));
}

/// The ones still up, newest first.
List<Sticky> pinned(Iterable<Sticky> all) => latestOf(all).where((s) => !s.down).toList()..sort((a, b) => b.created.compareTo(a.created));
