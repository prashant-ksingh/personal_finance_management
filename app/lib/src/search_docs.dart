// Every record of the board as something to search: one BoardDoc per record, newest version only.
// Made from the opened records in memory; nothing is stored or sent. The website has the same in
// web/src/search-docs.ts.

import 'board.dart';
import 'inbox.dart';
import 'life.dart';
import 'model.dart';
import 'pending.dart';
import 'search.dart';
import 'stickies.dart';
import 'tasks.dart';
import 'usage.dart';

class DocRow {
  const DocRow(this.label, this.value, {this.quiet = false});
  final String label;
  final String value;

  /// Shown in the detail, but its words do not find the record (dates, counts).
  final bool quiet;
}

class BoardDoc extends Doc {
  const BoardDoc({required super.id, required super.tab, required super.title, required super.text, required super.at, super.amount, required this.type, required this.when, required this.rows, required this.card});
  final String type;

  /// The day, in words.
  final String when;
  final List<DocRow> rows;

  /// The record its place on the tab belongs to (a contact's person, a point's decision).
  final String card;
}

/// The tabs in words, as on the website.
const tabLabel = {'home': 'Today', 'tasks': 'Tasks', 'inbox': 'Inbox', 'reviews': 'Reviews', 'money': 'Finance', 'pending': 'Pending', 'projects': 'Projects', 'people': 'People', 'health': 'Health', 'decisions': 'Decisions', 'bylaws': 'Bylaws'};

const _decisionStatus = {'cooling': 'Cooling', 'binding': 'Binding', 'withdrawn': 'Withdrawn', 'overturned': 'Overturned', 'completed': 'Completed', 'expired': 'Expired'};
const _reviewStatus = {'scheduled': 'Scheduled', 'open': 'Open', 'done': 'Done', 'absent': 'Absent'};
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

String _dayWords(String day) {
  final p = day.split('-').map(int.parse).toList();
  return '${p[2]} ${_months[p[1] - 1]} ${p[0]}';
}

String _dayOf(String iso) => localDay(DateTime.parse(iso).toLocal());

String _count(num v) => nice(v);

List<DocRow> _say(String label, String? value) => value == null || value.isEmpty ? const [] : [DocRow(label, value)];
List<DocRow> _show(String label, String? value) => value == null || value.isEmpty ? const [] : [DocRow(label, value, quiet: true)];

/// Limits and targets: each set is a new record, and the newest one counts.
List<T> _newest<T>(Iterable<T> rows, String Function(T) key, String Function(T) created) {
  final m = <String, T>{};
  for (final r in rows) {
    final seen = m[key(r)];
    if (seen == null || created(r).compareTo(created(seen)) > 0) m[key(r)] = r;
  }
  return m.values.toList();
}

List<BoardDoc> searchDocs(Iterable<Entry> entries, Iterable<Limit> limits, Iterable<Rec> others, DateTime now) {
  List<T> of<T extends Rec>() => latestOf(others.whereType<T>());
  final people = of<Person>();
  final names = {for (final p in people) p.id: p.name};
  final decisions = of<Decision>();
  final decided = {for (final d in decisions) d.id: d.title};

  final out = <BoardDoc>[];
  void put(String id, String created, String tab, String type, String title, String day, List<DocRow> rows, {int? amount, String? card}) {
    final all = [..._say('Type', type), ..._show('Day', _dayWords(day)), ..._show('Amount', amount == null ? null : formatRupees(amount)), ...rows];
    out.add(BoardDoc(
      id: id,
      tab: tab,
      type: type,
      title: title,
      text: [for (final r in all) if (!r.quiet) r.value].join(' '),
      at: '$day $created',
      when: _dayWords(day),
      rows: all,
      card: card ?? id,
      amount: amount,
    ));
  }

  for (final e in latestVersions(entries)) {
    final area = _say('Area', areaLabel[e.area]);
    switch (e.kind) {
      case 'task':
        put(e.id, e.created, 'tasks', kindLabel['task']!, e.text, e.day, [
          ..._say('Status', statusLabel[taskStatus(e)]),
          if (e.priority != null && e.priority != 'none') ..._say('Priority', priorityLabel[e.priority]),
          ..._show('Due', e.due == null ? null : _dayWords(e.due!)),
          ..._say('Label', e.allLabels.isEmpty ? null : e.allLabels.join(', ')),
          ..._say('Notes', e.notes),
          ..._say('Blocked by', e.blockedReason),
          ..._say('Project', of<Project>().where((p) => p.id == e.projectId).firstOrNull?.name),
          ...area,
        ]);
      case 'note' || 'schedule':
        put(e.id, e.created, 'home', kindLabel[e.kind]!, e.text, e.day, [..._show('Time', e.time), ...area]);
      default:
        put(e.id, e.created, 'money', kindLabel[e.kind]!, e.text, e.day, [
          ..._say('Category', categoryLabel[e.category]),
          ..._say('Person', names[e.personId]),
          ..._show('Necessary?', e.necessary == null ? null : (e.necessary! ? 'Necessary' : 'Not necessary')),
          if (e.important == true) ..._say('Marked', 'Important'),
          ..._say('Over a limit because', e.overReason),
          ..._say('Reason', e.why),
          ..._say('Comment', e.notes),
          ..._show('Paid by', methodLabel[e.method]),
          ...area,
        ], amount: e.amount);
    }
  }
  for (final s in of<Sticky>()) {
    if (!s.down) put(s.id, s.created, 'home', 'Sticky', s.text, _dayOf(s.created), const []);
  }
  for (final l in _newest(limits, (x) => x.category, (x) => x.created)) {
    put(l.id, l.created, 'money', 'Limit', '${categoryLabel[l.category]} limit', _dayOf(l.created), _show('For', 'Each month'), amount: l.amount);
  }
  for (final p in people) {
    put(p.id, p.created, 'people', 'Person', p.name, _dayOf(p.created), [
      ..._say('Who they are', p.relation),
      ..._say('How you know them', p.known),
      ..._show('Rating', p.rating == null ? null : '${p.rating} of 10'),
      ..._say('Colour', personColours[p.colour]?.label),
      ..._say('Notes', p.notes),
      ..._show('Keep in touch', p.keepInTouchDays == null ? null : 'Every ${p.keepInTouchDays} days'),
      ..._show('Limit each month', p.monthlyLimit == null ? null : formatRupees(p.monthlyLimit!)),
      if (p.status == 'archived') ..._say('Status', 'Archived'),
    ]);
  }
  for (final c in of<Contact>()) {
    final name = names[c.personId];
    put(c.id, c.created, 'people', 'Contact', name == null ? howLabel[c.how]! : '${howLabel[c.how]} with $name', c.day, [
      ..._say('Note', c.note),
      ..._say('Against the decision', decided[c.m['againstDecision']]),
      ..._say('Reason', c.reason),
    ], card: c.personId);
  }
  for (final p in of<Pending>()) {
    put(p.id, p.created, 'pending', p.kindWords, p.title, p.day, [
      ..._say('Person', names[p.personId]),
      ..._show('Due', p.due == null ? null : _dayWords(p.due!)),
      ..._say('Reason', p.why),
      ..._say('Paid by', methodLabel[p.method]),
      ..._say('Decision', decided[p.decisionId]),
      ..._say('Notes', p.notes),
      ..._say('Status', p.status == 'open' ? 'Open' : (p.status == 'done' ? 'Settled' : 'Dropped')),
      ..._say('Area', areaLabel[p.area]),
    ], amount: p.amount);
  }
  for (final d in decisions) {
    put(d.id, d.created, 'decisions', 'Decision', d.title, _dayOf(d.startedAt), [
      ..._say('Status', _decisionStatus[d.statusAt(now)]),
      ..._say('Reason', d.reason),
      ..._say('Person', names[d.personId]),
      ..._show('Binding from', _dayWords(localDay(d.bindingAt.toLocal()))),
      ..._show('Until', d.endDate == null ? null : _dayWords(d.endDate!)),
      ..._say('Put in place', d.placed == null ? null : (d.placed == 'bylaw' ? 'Bylaws' : 'Implemented')),
      ..._show('In effect from', d.effective == null ? null : _dayWords(d.effective!)),
      ..._say('Review', d.review ? 'Marked for review' : null),
      ..._say('Conclusion', d.note),
      ..._say('Area', areaLabel[d.area]),
    ]);
  }
  for (final p in of<Point>()) {
    put(p.id, p.created, 'decisions', 'Point', p.text, _dayOf(p.created), _say('On the decision', decided[p.decisionId]), card: p.decisionId);
  }
  for (final b in of<Bylaw>()) {
    put(b.id, b.created, 'bylaws', 'Bylaw', b.title, _dayOf(b.created), [..._show('Number', '${b.number}'), ..._say('Text', b.text), ..._say('Status', b.status == 'repealed' ? 'Repealed' : 'In force')]);
  }
  for (final p in of<Project>()) {
    put(p.id, p.created, 'projects', 'Project', p.name, p.start, [
      ..._say('Status', projectStatusLabel[p.status]),
      ..._show('Progress', '${p.progress}%'),
      ..._show('Due', _dayWords(p.due)),
      ..._say('Why it is behind', p.behindReason),
      ..._say('Area', areaLabel[p.area]),
    ]);
  }
  for (final h in of<HealthLog>()) {
    if (h.removed) continue;
    put(h.id, h.created, 'health', 'Health', '${healthLabel[h.kind]} ${_count(h.value)} ${healthUnit[h.kind]}', h.day, _say('Note', h.note));
  }
  for (final t in _newest(of<HealthTarget>(), (x) => x.target, (x) => x.created)) {
    put(t.id, t.created, 'health', 'Target', '${targetLabel[t.target]}: ${_count(t.amount)}', _dayOf(t.created), const []);
  }
  for (final h in of<Habit>()) {
    put(h.id, h.created, 'health', 'Habit', h.name, h.start, [
      ..._say('Kind', h.days == null ? habitModeLabel[h.mode] : '${habitModeLabel[h.mode]}, ${h.days} days'),
      if (h.when != 'any') ..._say('When', habitWhenLabel[h.when]),
      if (h.status == 'archived') ..._say('Status', 'Archived'),
      ..._say('Area', areaLabel[h.area]),
    ]);
  }
  for (final m in of<Meal>()) {
    if (m.removed) continue;
    put(m.id, m.created, 'health', 'Food', m.text, m.day, [
      ..._say('Meal', mealLabel[m.meal]),
      ..._say('Where', m.place == 'home' ? 'Home' : 'Outside'),
      ..._show('How much', m.amount == null ? null : measure(m.amount!, m.unit)),
      ..._show('Protein', m.protein == null ? null : '${nice(m.protein!)} g'),
      ..._show('Energy', m.kcal == null ? null : '${nice(m.kcal!)} kcal'),
      ..._say('Note', m.note),
      ..._say('Area', areaLabel[m.area]),
    ]);
  }
  for (final g in of<Grocery>()) {
    if (g.removed) continue;
    put(g.id, g.created, 'health', 'Grocery', g.text, _dayOf(g.created), [..._say('How much', g.qty), ..._say('Status', g.got ? 'Got it' : 'To buy')]);
  }
  for (final x in _newest(of<MealPlan>(), (x) => '${x.day} ${x.meal}', (x) => x.created)) {
    if (x.text.isNotEmpty) put(x.id, x.created, 'health', 'Meal plan', x.text, x.day, _say('Meal', mealLabel[x.meal]));
  }
  for (final l in activeLimits(others.whereType<UsageLimit>())) {
    put(l.id, l.created, 'health', 'Screen-time limit', l.name, _dayOf(l.created), [..._show('Each day', spent(l.minutes)), ..._say('Apps', l.apps.isEmpty ? 'The whole phone' : l.apps.map((a) => a.name).join(', '))]);
  }
  final projects = {for (final p in of<Project>()) p.id: p.name};
  for (final (:item, :since) in inboxList(others.whereType<InboxItem>())) {
    put(item.id, item.created, 'inbox', 'Inbox', item.title, _dayOf(since), [
      ..._say('From', item.url == null ? null : sourceOf(item.url!)),
      ..._show('Link', item.url),
      ..._say('Note', item.note),
      ..._say('Idea for', ideaLabel[item.idea]),
      ..._say('Tags', item.tags.join(', ')),
      ..._say('Project', projects[item.projectId]),
      ..._say('Status', inboxStatusLabel[item.status]),
      ..._say('Area', areaLabel[item.area]),
    ]);
  }
  for (final r in of<Review>()) {
    put(r.id, r.created, 'reviews', 'Review', periodLabel[r.period]!, _dayOf(r.scheduledAt), [
      ..._show('For', r.key),
      ..._say('Status', _reviewStatus[r.status]),
      ..._say('Conclusion', r.conclusion),
      ..._say('Absent because', r.absentReason),
    ]);
  }
  return out;
}
