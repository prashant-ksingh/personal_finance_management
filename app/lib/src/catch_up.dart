// Catch up (owner 2026-12-17, D3): what changed since this phone was last used. What came from the
// other devices, and what time itself changed. The same rules as web/src/catch-up.ts.

import 'board.dart';
import 'life.dart';
import 'model.dart';
import 'pending.dart';
import 'search_docs.dart';

/// [doc]: the record it opens.
typedef News = ({String key, String title, String sub, String tab, String? card, BoardDoc? doc});
const maxNews = 50;

/// [since]: when this phone was last used. [opened]: when it was opened now; later changes are his own.
List<News> catchUp(Iterable<Entry> entries, Iterable<Limit> limits, Iterable<Rec> others, {required DateTime since, required DateTime opened, required DateTime now}) {
  List<T> of<T extends Rec>() => latestOf(others.whereType<T>());
  bool made(String iso, bool Function(DateTime) ok) => ok(DateTime.parse(iso));
  final month = monthOf(now), caps = currentLimits(limits);
  int spent(String c, Iterable<Entry> es) => latestVersions(es.toList()).where((e) => e.kind == 'spend' && e.category == c && e.day.startsWith('$month-')).fold(0, (n, e) => n + (e.amount ?? 0));
  final before = entries.where((e) => made(e.created, (t) => !t.isAfter(since))).toList();
  final contacts = others.whereType<Contact>().toList();
  final today = localDay(now), then = localDay(since);
  final fresh = {
    for (final e in entries)
      if (made(e.created, (t) => t.isAfter(since) && t.isBefore(opened))) e.id,
    for (final l in limits)
      if (made(l.created, (t) => t.isAfter(since) && t.isBefore(opened))) l.id,
    for (final r in others)
      if (made(r.created, (t) => t.isAfter(since) && t.isBefore(opened))) r.id,
  };
  return [
    for (final c in categoryLabel.keys)
      if (caps[c] != null && spent(c, entries) > caps[c]! && spent(c, before) <= caps[c]!) (key: 'limit-$c', title: 'Over the ${categoryLabel[c]} limit', sub: 'This month', tab: 'money', card: null, doc: null),
    for (final p in openPending(of<Pending>()))
      if (p.lateOn(today) && !p.lateOn(then)) (key: 'late-${p.id}', title: p.title, sub: 'Its day has passed', tab: 'pending', card: p.id, doc: null),
    for (final p in of<Project>())
      if (p.behind(now) && !p.behind(since)) (key: 'behind-${p.id}', title: p.name, sub: 'Now behind', tab: 'projects', card: p.id, doc: null),
    for (final d in of<Decision>())
      if (d.statusAt(now) == 'binding' && d.bindingAt.isAfter(since) && !d.bindingAt.isAfter(now)) (key: 'binding-${d.id}', title: d.title, sub: 'Now binding', tab: 'decisions', card: d.id, doc: null),
    for (final p in of<Person>())
      if (dueForContact(p, contacts, now) && !dueForContact(p, contacts, since)) (key: 'talk-${p.id}', title: 'Get in touch with ${p.name}', sub: 'Due now', tab: 'people', card: p.id, doc: null),
    if (fresh.isNotEmpty)
      for (final d in searchDocs(entries, limits, others, now))
        if (fresh.contains(d.id)) (key: 'doc-${d.id}', title: d.title, sub: '${d.type}, from another device', tab: d.tab, card: null, doc: d),
  ].take(maxNews).toList();
}
