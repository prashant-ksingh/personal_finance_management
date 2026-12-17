// Private things (owner 2026-12-17, D11): personal relations, food, health, everything personal, and
// personal money. One switch on this phone hides them everywhere; the fingerprint or the password
// shows them again. Nothing is changed, and sync goes on. The same rules as web/src/private.ts.

import 'board.dart';
import 'model.dart';

const _whole = {'person', 'contact', 'health', 'healthTarget', 'habit', 'habitTick', 'portion', 'meal', 'grocery', 'mealPlan', 'planner', 'usage', 'usageLimit', 'review'};

/// What may be seen while private things are hidden, and how many are not.
({List<Entry> entries, List<Rec> others, int hidden}) withoutPrivate(List<Entry> entries, List<Rec> others) {
  // The newest version says where a thing belongs now; its older versions follow it.
  final newEntries = <String, Entry>{}, newOthers = <String, Rec>{};
  String keyOf(Rec r) => '${r.m['type']}:${r.id}';
  for (final e in entries) {
    final had = newEntries[e.id];
    if (had == null || e.version > had.version) newEntries[e.id] = e;
  }
  for (final r in others) {
    final had = newOthers[keyOf(r)];
    if (had == null || r.version > had.version) newOthers[keyOf(r)] = r;
  }
  final goneEntries = {for (final e in newEntries.values) if (e.area == 'personal') e.id};
  final gone = {for (final r in newOthers.entries) if (_whole.contains(r.value.m['type']) || r.value.m['area'] == 'personal') r.key};
  for (final r in newOthers.entries) {
    if (r.value case Point p when !newOthers.containsKey('decision:${p.decisionId}') || gone.contains('decision:${p.decisionId}')) gone.add(r.key);
  }
  return (
    entries: [for (final e in entries) if (!goneEntries.contains(e.id)) e],
    others: [for (final r in others) if (!gone.contains(keyOf(r))) r],
    hidden: goneEntries.length + gone.length,
  );
}

/// The same reminders at the same times, but one about a private thing does not say what it is.
List<Alert> quietAlerts(List<Alert> all, List<Alert> seeable) {
  final open = {for (final a in seeable) a.id: a};
  return [for (final a in all) open[a.id] ?? Alert(a.id, a.at, 'A private reminder', 'Open PRFC to see it.', onTime: a.onTime)];
}
