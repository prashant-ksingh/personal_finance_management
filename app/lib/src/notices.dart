// Everything waiting on the owner, the most urgent kind first (owner 2026-12-17, D17). The same
// list as needsYou in web/src/dashboard.ts, plus what is close (on_top.dart).

import 'board.dart';
import 'model.dart';
import 'on_top.dart';
import 'pending.dart';

List<TopRow> notices({
  required DateTime now,
  Iterable<Entry> entries = const [],
  Iterable<Pending> pending = const [],
  Iterable<Person> people = const [],
  Iterable<Contact> contacts = const [],
  Iterable<Project> projects = const [],
  Iterable<Decision> decisions = const [],
  Iterable<Review> reviews = const [],
  Iterable<HealthLog> health = const [],
  Map<String, num> targets = const {},
}) {
  final top = onTop('home', now: now, entries: entries, pending: pending, people: people, projects: projects, decisions: decisions);
  final said = {for (final r in top) r.key};
  final missed = latestOf(reviews).where((r) => (r.status == 'scheduled' || r.status == 'open') && !now.isBefore(periodBounds(r.period, r.key).end)).toList()
    ..sort((a, b) => a.scheduledAt.compareTo(b.scheduledAt));
  final short = shortfalls(health, targets, now);
  return [
    for (final r in missed) (key: 'missed-${r.id}', title: '${periodLabel[r.period]} missed', sub: 'Mark it held or absent, with the reason', bad: true, tab: 'reviews', card: r.id),
    if (eveningDue(reviews, now)) (key: 'evening', title: 'Evening review', sub: 'About ten minutes', bad: false, tab: 'reviews', card: null),
    ...top.where((r) => r.bad),
    for (final p in projects)
      if (p.behind(now) && !said.contains(p.id)) (key: 'project-${p.id}', title: p.name, sub: p.explainBehind(now), bad: true, tab: 'projects', card: p.id),
    for (final p in people)
      if (dueForContact(p, contacts, now))
        (key: 'person-${p.id}', title: 'Get in touch with ${p.name}', sub: switch (daysSince(p, contacts, now)) { null => 'No contact logged yet', final d => 'Last contact $d days ago' }, bad: false, tab: 'people', card: p.id),
    ...top.where((r) => !r.bad),
    if (short.isNotEmpty) (key: 'health', title: 'Health this week', sub: short.first, bad: true, tab: 'health', card: null),
  ];
}
