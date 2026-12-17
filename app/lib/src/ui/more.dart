// The screens from the side menu (approved sample, 2026-12-15): Decisions, Projects, Health,
// Bylaws and Reports. Same rules as the website; every change is a new version.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../model.dart';
import '../parts.dart';
import '../tasks.dart';
import 'chart.dart';
import 'common.dart';
import 'numbers.dart';
import 'on_top.dart';
import 'home.dart';
import 'inbox.dart';
import 'life.dart';
import 'money.dart';
import 'search.dart';
import 'tasks_board.dart';
import 'theme.dart';

// ------------------------------------------------------------------ decisions

const decisionStatusLabel = {
  'cooling': 'Cooling',
  'binding': 'Binding',
  'withdrawn': 'Withdrawn',
  'overturned': 'Overturned',
  'completed': 'Completed',
  'expired': 'Expired',
};

/// The parts of the page: the tab, the heading, and the words when it is empty.
const _sections = {
  'review': ('For review', 'MARKED FOR REVIEW', 'Nothing is marked for review.'),
  'pending': ('Pending', 'PENDING', 'Nothing cooling.'),
  'locked': ('Locked', 'LOCKED', 'No locked decisions.'),
  'placed': ('In place', 'IN THE BYLAWS OR IMPLEMENTED', 'Nothing put in place yet.'),
  'closed': ('Closed', 'CLOSED', 'No closed decisions.'),
};
const _decisionTabs = ['pending', 'locked', 'placed', 'review', 'closed'];

class DecisionsPage extends StatefulWidget {
  const DecisionsPage({super.key, required this.state});
  final AppState state;
  @override
  State<DecisionsPage> createState() => _DecisionsPageState();
}

class _DecisionsPageState extends State<DecisionsPage> {
  String tab = 'all';

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final now = s.clock();
    final all = s.decisions..sort((a, b) => b.startedAt.compareTo(a.startedAt));
    final live = all.where((d) => !d.closedAt(now)).toList();
    List<Decision> group(String k) => all.where((d) => d.sectionAt(now) == k).toList();
    return SubPage(
      title: 'Decisions',
      search: SearchField(state: s, tab: 'decisions'),
      kicker: '${live.length} in force or cooling',
      fab: FloatingActionButton.extended(heroTag: 'newdecision', onPressed: () => newDecision(context, s), icon: const Icon(Icons.add), label: const Text('New decision')),
      children: [
        OnTopPanel(state: s, tab: 'decisions'),
        Panel(children: [
          Text('A new decision cools for 24 or 48 hours. While it cools you can change or withdraw it; then it binds, and only the evening review can overturn it.',
              style: TextStyle(fontSize: 15, color: p.muted)),
        ]),
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: chipRow([('all', 'All ${all.length}'), for (final k in _decisionTabs) (k, '${_sections[k]!.$1} ${group(k).length}')], tab, (v) => setState(() => tab = v)),
        ),
        if (tab == 'all' && all.isEmpty) Panel(children: [Text('No decisions yet.', style: TextStyle(color: p.muted, fontSize: 15))]),
        for (final k in _sections.keys)
          if (tab == k || (tab == 'all' && group(k).isNotEmpty)) ...[
            Padding(padding: const EdgeInsets.fromLTRB(6, 8, 6, 8), child: Text(_sections[k]!.$2, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.muted))),
            if (group(k).isEmpty) Panel(children: [Text(_sections[k]!.$3, style: TextStyle(color: p.muted, fontSize: 15))]),
            // All shows the newest 20 closed ones; the Closed tab shows every one.
            for (final d in tab == 'all' && k == 'closed' ? group(k).take(20) : group(k)) _DecisionCard(key: ValueKey(d.id), state: s, d: d),
          ],
      ],
    );
  }
}

class _DecisionCard extends StatelessWidget {
  const _DecisionCard({super.key, required this.state, required this.d});
  final AppState state;
  final Decision d;

  Future<void> _do(BuildContext context, Decision Function() f, String done) async {
    try {
      await state.save(f());
      doneFeel();
      if (context.mounted) toast(context, done);
    } on ArgumentError catch (e) {
      if (context.mounted) toast(context, '${e.message}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final now = state.clock();
    final st = d.statusAt(now);
    final today = localDay(now);
    final b = d.bindingAt.toLocal();
    final points = state.points.where((x) => x.decisionId == d.id).toList()..sort((a, b) => a.created.compareTo(b.created));
    final person = d.personId == null ? null : state.people.where((x) => x.id == d.personId).firstOrNull;
    final (fg, bg) = switch (st) {
      'cooling' => (p.gold, p.goldSoft),
      'binding' => (p.blueInk, p.blueSoft),
      'completed' => (p.green, p.greenSoft),
      _ => (p.muted, p.soft),
    };
    return Panel(children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: Text(d.title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: p.text))),
        const SizedBox(width: 8),
        Tag(decisionStatusLabel[st]!, color: fg, bg: bg),
      ]),
      const SizedBox(height: 4),
      Text(
        [
          areaLabel[d.area]!,
          if (st == 'cooling') 'binds ${dayWords(localDay(b), today)} at ${two(b.hour)}:${two(b.minute)}',
          if (d.endDate != null) 'until ${dayWords(d.endDate!, today)}',
          if (person != null) 'about ${person.name}',
        ].join(' · '),
        style: TextStyle(fontSize: 14, color: p.muted),
      ),
      if (d.reason.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(d.reason, style: TextStyle(fontSize: 15, color: p.text))),
      if (d.note != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Conclusion: ${d.note}', style: TextStyle(fontSize: 15, color: p.muted))),
      if (d.placed != null && st == 'binding')
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(
            switch ((d.placed, d.bylawId)) {
              ('implemented', _) => 'Implemented, in effect from ${dayWords(d.effective!, today)}',
              (_, null) => 'Sent to the bylaws, in effect from ${dayWords(d.effective!, today)}. The monthly review on the website writes it.',
              _ => 'In the bylaws, in effect from ${dayWords(d.effective!, today)}',
            },
            style: TextStyle(fontSize: 15, color: p.text),
          ),
        ),
      for (final x in points) Padding(padding: const EdgeInsets.only(top: 6), child: Text('• ${x.text}', style: TextStyle(fontSize: 15, color: p.text))),
      if (!d.closedAt(now)) ...[
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          QuickButton('＋ Point', onPressed: () async {
            final t = await _ask(context, 'A point on “${d.title}”', 'The point');
            if (t != null && t.trim().isNotEmpty && context.mounted) _doPoint(context, t);
          }),
          if (st == 'cooling') ...[
            QuickButton('Change', onPressed: () async {
              final t = await _ask(context, 'Change the decision', 'The decision', initial: d.title);
              if (t != null && context.mounted) _do(context, () => d.changed(state.clock(), title: t), 'Changed; it cools again from now');
            }),
            QuickButton('Withdraw', onPressed: () => _do(context, () => d.withdrawn(state.clock()), 'Withdrawn')),
          ],
          if (st == 'binding') ...[
            QuickButton('Mark completed', onPressed: () => _do(context, () => d.completed(state.clock()), 'Completed')),
            if (d.refusal('place', now) == null) QuickButton(d.placed == null ? 'Put in place' : 'Change how or when', onPressed: () => openSheet(context, _PlaceSheet(state: state, d: d))),
            QuickButton(d.review ? 'Review done' : 'Mark for review', onPressed: () => _do(context, () => d.marked(!d.review, state.clock()), d.review ? 'No longer marked' : 'Marked for review')),
          ],
        ]),
      ],
    ]);
  }

  Future<void> _doPoint(BuildContext context, String text) async {
    try {
      await state.save(Point.fresh(d.id, text, state.clock(), state.newId()));
      if (context.mounted) toast(context, 'Point added');
    } on ArgumentError catch (e) {
      if (context.mounted) toast(context, '${e.message}');
    }
  }
}

/// Carried out, or sent to the bylaws, and from which day.
class _PlaceSheet extends StatefulWidget {
  const _PlaceSheet({required this.state, required this.d});
  final AppState state;
  final Decision d;
  @override
  State<_PlaceSheet> createState() => _PlaceSheetState();
}

class _PlaceSheetState extends State<_PlaceSheet> {
  late String how = widget.d.placed ?? 'implemented';
  late String day = widget.d.effective ?? localDay(widget.state.clock());
  String error = '';

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    try {
      await widget.state.save(widget.d.put(how, day, widget.state.clock()));
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      if (mounted) setState(() => error = whyNot(e));
    }
  }

  @override
  Widget build(BuildContext context) => SheetBody('Put in place', [
        Text(widget.d.title, style: TextStyle(fontSize: 16, color: Pal.of(context).text)),
        sheetLabel(context, 'How'),
        chipRow([('implemented', 'Implemented'), ('bylaw', 'Send to the bylaws')], how, (v) => setState(() => how = v)),
        sheetLabel(context, 'In effect from'),
        Align(
          alignment: Alignment.centerLeft,
          child: QuickButton(dayWords(day, localDay(widget.state.clock())), onPressed: () async {
            final d = await showDatePicker(context: context, initialDate: DateTime.parse(day), firstDate: DateTime(2020), lastDate: DateTime(2100));
            if (d != null && mounted) setState(() => day = localDay(d));
          }),
        ),
        if (how == 'bylaw') Padding(padding: const EdgeInsets.only(top: 10), child: Text('It waits until the monthly review on the website writes it.', style: TextStyle(fontSize: 14, color: Pal.of(context).muted))),
        ErrorText(error),
        const SizedBox(height: 14),
        FilledButton(onPressed: _save, child: const Text('Save')),
      ]);
}

Future<String?> _ask(BuildContext context, String title, String label, {String initial = ''}) {
  final t = TextEditingController(text: initial);
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Field(t, label, lines: 2, autofocus: true),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(t.text), child: const Text('Save')),
      ],
    ),
  );
}

Future<void> newDecision(BuildContext context, AppState s, {String? personId}) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _DecisionSheet(state: s, personId: personId),
    );

class _DecisionSheet extends StatefulWidget {
  const _DecisionSheet({required this.state, this.personId});
  final AppState state;
  final String? personId;
  @override
  State<_DecisionSheet> createState() => _DecisionSheetState();
}

class _DecisionSheetState extends State<_DecisionSheet> {
  final title = TextEditingController();
  final reason = TextEditingController();
  String area = 'personal';
  int hours = 24;
  String? endDate;
  late String? personId = widget.personId;
  String error = '';

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final s = widget.state;
    try {
      await s.save(Decision.fresh(area: area, title: title.text, reason: reason.text, coolingHours: hours, now: s.clock(), id: s.newId(), endDate: endDate, personId: personId));
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } on ArgumentError catch (e) {
      setState(() => error = '${e.message}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final s = widget.state;
    Widget label(String t) => Padding(padding: const EdgeInsets.only(top: 14, bottom: 6), child: Text(t, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.muted)));
    return Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text('New decision', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: p.text)),
          const SizedBox(height: 12),
          Field(title, 'The decision', autofocus: true),
          const SizedBox(height: 10),
          Field(reason, 'Why (optional)', lines: 2),
          label('COOLING'),
          Wrap(spacing: 8, children: [
            for (final h in [24, 48]) ChoiceChip(showCheckmark: false, label: Text('$h hours'), selected: hours == h, onSelected: (_) => setState(() => hours = h)),
          ]),
          label('AREA'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final a in areas) ChoiceChip(showCheckmark: false, label: Text(areaLabel[a]!), selected: area == a, onSelected: (_) => setState(() => area = a)),
          ]),
          if (showPeople) label('ABOUT A PERSON (OPTIONAL)'),
          if (showPeople) Wrap(spacing: 8, runSpacing: 8, children: [
            ChoiceChip(showCheckmark: false, label: const Text('Nobody'), selected: personId == null, onSelected: (_) => setState(() => personId = null)),
            for (final x in s.people) ChoiceChip(showCheckmark: false, label: Text(x.name), selected: personId == x.id, onSelected: (_) => setState(() => personId = x.id)),
          ]),
          label('ENDS (OPTIONAL)'),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              icon: const Icon(Icons.event),
              label: Text(endDate ?? 'No end date'),
              onPressed: () async {
                final d = await showDatePicker(context: context, initialDate: s.clock().add(const Duration(days: 30)), firstDate: s.clock(), lastDate: DateTime(2100));
                setState(() => endDate = d == null ? null : localDay(d));
              },
            ),
          ),
          ErrorText(error),
          const SizedBox(height: 14),
          FilledButton(onPressed: _save, child: const Text('Start cooling')),
        ]),
      ),
    );
  }
}

// ------------------------------------------------------------------ projects

class ProjectsPage extends StatefulWidget {
  const ProjectsPage({super.key, required this.state, this.inTab = false});
  final AppState state;
  final bool inTab;
  @override
  State<ProjectsPage> createState() => _ProjectsPageState();
}

class _ProjectsPageState extends State<ProjectsPage> {
  String tab = 'all';

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final now = s.clock();
    final list = s.projects..sort((a, b) => a.due.compareTo(b.due));
    final active = list.where((x) => x.open).toList();
    int count(String k) => list.where((x) => x.status == k).length;
    final shown = list.where((x) => tab == 'all' || x.status == tab).toList();
    return SubPage(
      title: 'Projects',
      inTab: widget.inTab,
      search: SearchField(state: s, tab: 'projects'),
      kicker: '${active.length} running',
      fab: FloatingActionButton.extended(heroTag: 'newproject', onPressed: () => _newProject(context, s), icon: const Icon(Icons.add), label: const Text('New project')),
      children: [
        OnTopPanel(state: s, tab: 'projects'),
        NumbersPanel(state: s, tab: 'projects'),
        if (list.isEmpty) Panel(children: [Text('No projects yet.', style: TextStyle(color: p.muted, fontSize: 15))]),
        if (list.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: chipRow([
              ('all', 'All ${list.length}'),
              for (final k in projectStatusLabel.keys)
                if (k != 'paused' || count(k) > 0 || tab == k) (k, '${projectStatusLabel[k]} ${count(k)}'),
            ], tab, (v) => setState(() => tab = v)),
          ),
        if (list.isNotEmpty && shown.isEmpty) Panel(children: [Text('Nothing here.', style: TextStyle(color: p.muted, fontSize: 15))]),
        for (final x in shown) _ProjectCard(key: ValueKey(x.id), state: s, x: x, now: now),
      ],
    );
  }
}

class _ProjectCard extends StatelessWidget {
  const _ProjectCard({super.key, required this.state, required this.x, required this.now});
  final AppState state;
  final Project x;
  final DateTime now;

  Future<void> _status(BuildContext context) async {
    final v = await pickOne<String>(context, title: 'Status of ${x.name}', current: x.status, options: [for (final k in projectStatusLabel.keys) (k, projectStatusLabel[k]!, null)]);
    if (v == null || v == x.status || !context.mounted) return;
    final why = v == 'blocked' ? await askBlocked(context) : null;
    if ((v == 'blocked' && why == null) || !context.mounted) return;
    await keepIt(context, () => state.save(x.withStatus(v, state.clock(), blockedBy: why)), '${x.name}: ${projectStatusLabel[v]}');
  }

  Future<void> _progress(BuildContext context, int value) async {
    var reason = '';
    final next = x.withProgress(value, state.clock());
    if (next.behind(now)) {
      final r = await _ask(context, 'It is behind. Why?', 'The reason (one line)');
      if (r == null || r.trim().isEmpty) return;
      reason = r;
    }
    await state.save(x.withProgress(value, state.clock(), reason: reason));
    tapFeel();
    if (context.mounted) toast(context, '${x.name}: $value%');
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final behind = x.behind(now);
    final exp = x.expected(now);
    final work = projectWork(state.latest, x.id);
    final today = localDay(now);
    return Panel(children: [
      Row(children: [
        Expanded(child: Text(x.name, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: p.text))),
        if (x.status == 'done')
          Tag('Done', color: p.green, bg: p.greenSoft)
        else if (x.status == 'blocked')
          Tag('Blocked', color: p.red, bg: p.redSoft)
        else if (x.status != 'active')
          Tag(projectStatusLabel[x.status]!, color: p.muted, bg: p.soft)
        else
          Tag(behind ? 'Behind' : 'On track', color: behind ? p.red : p.green, bg: behind ? p.redSoft : p.greenSoft),
      ]),
      const SizedBox(height: 4),
      Text('${x.progress}% done · $exp% expected by today · due ${dayWords(x.due, today)}', style: TextStyle(fontSize: 14, color: p.muted)),
      const SizedBox(height: 8),
      Bar(x.progress / 100, expected: exp / 100, bad: behind),
      if (behind) Padding(padding: const EdgeInsets.only(top: 6), child: Text(x.behindReason == null ? x.explainBehind(now) : 'Why: ${x.behindReason}', style: TextStyle(fontSize: 14, color: p.red))),
      if (x.blockedReason != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Blocked: ${x.blockedReason}', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.red))),
      if (x.open) ...[
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          QuickButton('＋5%', strong: true, onPressed: () => _progress(context, (x.progress + 5).clamp(0, 100))),
          QuickButton('Set %', onPressed: () async {
            final v = await pickOne<int>(context, title: 'Progress of ${x.name}', current: x.progress, options: [for (var i = 0; i <= 100; i += 10) (i, '$i%', null)]);
            if (v != null && context.mounted) _progress(context, v);
          }),
          QuickButton(x.status == 'paused' ? 'Resume' : 'Pause', onPressed: () async {
            await state.save(x.withStatus(x.status == 'paused' ? 'active' : 'paused', state.clock()));
          }),
        ]),
      ],
      const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 8, children: [
        QuickButton('Status: ${projectStatusLabel[x.status]}', onPressed: () => _status(context)),
        QuickButton(work.total == 0 ? 'Work items ›' : 'Work items ${work.done} of ${work.total} ›', onPressed: () => openPage(context, state, (s) => TasksBoardPage(state: s, projectId: x.id))),
      ]),
      FiledLinks(state: state, projectId: x.id),
    ]);
  }
}

Future<void> _newProject(BuildContext context, AppState s) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _ProjectSheet(state: s),
    );

class _ProjectSheet extends StatefulWidget {
  const _ProjectSheet({required this.state});
  final AppState state;
  @override
  State<_ProjectSheet> createState() => _ProjectSheetState();
}

class _ProjectSheetState extends State<_ProjectSheet> {
  final name = TextEditingController();
  String area = 'professional';
  late String start = localDay(widget.state.clock());
  String? due;
  String error = '';

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final s = widget.state;
    if (due == null) return setState(() => error = 'Pick the due date.');
    try {
      await s.save(newProject(name: name.text, area: area, start: start, due: due!, now: s.clock(), id: s.newId()));
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } on ArgumentError catch (e) {
      setState(() => error = '${e.message}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Text('New project', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: p.text)),
        const SizedBox(height: 12),
        Field(name, 'Name', autofocus: true),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final a in areas) ChoiceChip(showCheckmark: false, label: Text(areaLabel[a]!), selected: area == a, onSelected: (_) => setState(() => area = a)),
        ]),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          icon: const Icon(Icons.event),
          label: Text(due == null ? 'Pick the due date' : 'Due $due'),
          onPressed: () async {
            final now = widget.state.clock();
            final d = await showDatePicker(context: context, initialDate: now.add(const Duration(days: 30)), firstDate: now, lastDate: DateTime(2100));
            if (d != null) setState(() => due = localDay(d));
          },
        ),
        ErrorText(error),
        const SizedBox(height: 14),
        FilledButton(onPressed: _save, child: const Text('Add project')),
      ]),
    );
  }
}

// ------------------------------------------------------------------ health

class HealthPage extends StatelessWidget {
  const HealthPage({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final s = state;
    final p = Pal.of(context);
    final now = s.clock();
    final logs = s.healthLogs;
    final w = weekSummary(logs, now);
    final t = s.targets;
    final short = shortfalls(logs, t, now);
    final weights = logs.where((l) => l.kind == 'weight').toList()..sort((a, b) => a.day.compareTo(b.day));
    final recent = [...logs]..sort((a, b) => b.day.compareTo(a.day) == 0 ? b.created.compareTo(a.created) : b.day.compareTo(a.day));
    final today = localDay(now);
    final maxSteps = w.daily.fold<int>(1, (m, v) => v > m ? v : m);
    Widget stat(String label, String value, String? target) => Expanded(
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: p.soft, borderRadius: BorderRadius.circular(16)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: TextStyle(fontSize: 14, color: p.muted)),
              Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: p.text)),
              if (target != null) Text(target, style: TextStyle(fontSize: 14, color: p.muted)),
            ]),
          ),
        );
    return SubPage(
      title: 'Health',
      search: SearchField(state: s, tab: 'health'),
      kicker: 'This week, ${(now.weekday + 6) % 7 + 1} days in',
      children: [
        LifeLinks(state: s),
        NumbersPanel(state: s, tab: 'health'),
        Panel(children: [
          Row(children: [
            stat('Workouts', '${w.workouts}', t['workouts'] == null ? null : 'of ${t['workouts']}'),
            const SizedBox(width: 8),
            stat('Steps a day', '${w.stepsPerDay}', t['stepsPerDay'] == null ? null : 'target ${t['stepsPerDay']}'),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            stat('Sleep', w.sleepAverage == null ? '—' : '${w.sleepAverage} h', t['sleepHours'] == null ? null : 'target ${t['sleepHours']} h'),
            const SizedBox(width: 8),
            stat('Weight', weights.isEmpty ? '—' : '${weights.last.value} kg', weights.isEmpty ? null : dayWords(weights.last.day, today)),
          ]),
          const SizedBox(height: 14),
          Semantics(
            label: 'Steps this week: ${[for (var i = 0; i < 7; i++) '${weekdays[i]} ${w.daily[i]}'].join(', ')}',
            excludeSemantics: true,
            child: SizedBox(
              height: 90,
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                for (var i = 0; i < 7; i++)
                  Expanded(
                    child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                      Container(
                        height: 60 * w.daily[i] / maxSteps + 2,
                        margin: const EdgeInsets.symmetric(horizontal: 6),
                        decoration: BoxDecoration(color: i == (now.weekday + 6) % 7 ? p.blue : p.blueSoft, borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                      ),
                      const SizedBox(height: 4),
                      Text(weekdays[i].substring(0, 1), style: TextStyle(fontSize: 14, color: p.muted)),
                    ]),
                  ),
              ]),
            ),
          ),
        ]),
        if (short.isNotEmpty)
          Panel(color: p.goldSoft, children: [
            for (final x in short) Text('• $x', style: TextStyle(fontSize: 15, color: p.gold, fontWeight: FontWeight.w700)),
          ]),
        if (s.planner.on('water')) WaterPanel(state: s),
        if (s.planner.on('mood')) MoodPanel(state: s),
        Panel(children: [
          const PanelHead('Log', sub: 'One tap, then the number'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final k in healthLabel.keys.where((k) => k != 'water' && k != 'mood')) QuickButton('${_healthIcon[k]} ${healthLabel[k]}', onPressed: () => _log(context, s, k)),
          ]),
        ]),
        Panel(children: [
          PanelHead('Targets', trailing: QuickButton('Set', onPressed: () => _target(context, s))),
          for (final k in targetLabel.keys) Line(title: targetLabel[k]!, sub: t[k] == null ? 'Not set' : '${t[k]}', divider: k != targetLabel.keys.last),
        ]),
        Panel(children: [
          const PanelHead('Recent'),
          if (recent.isEmpty) Text('Nothing logged yet.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final l in recent.take(15))
            Line(lead: Disc(_healthIcon[l.kind]!, bg: p.soft, fg: p.text), title: '${healthLabel[l.kind]}: ${l.value} ${healthUnit[l.kind]}', sub: [dayWords(l.day, today), if (l.note.isNotEmpty) l.note, if (l.fromPhone) 'counted by the phone'].join(' · '), divider: l != recent.take(15).last),
        ]),
      ],
    );
  }
}

const _healthIcon = {'workout': '🏋', 'walk': '🚶', 'weight': '⚖', 'sleep': '🌙', 'water': '💧', 'mood': '🙂', 'heart': '♥'};

Future<void> _log(BuildContext context, AppState s, String kind) async {
  final t = await _ask(context, '${healthLabel[kind]} today', 'How many ${healthUnit[kind]}?');
  if (t == null || !context.mounted) return;
  final v = num.tryParse(t.replaceAll(',', '').trim());
  try {
    if (v == null) throw ArgumentError('Write a number.');
    await s.save(HealthLog.fresh(kind: kind, day: localDay(s.clock()), value: v, note: '', now: s.clock(), id: s.newId()));
    doneFeel();
    if (context.mounted) toast(context, '${healthLabel[kind]} logged');
  } on ArgumentError catch (e) {
    if (context.mounted) toast(context, '${e.message}');
  }
}

Future<void> _target(BuildContext context, AppState s) async {
  final k = await pickOne<String>(context, title: 'Which target?', options: [for (final k in targetLabel.keys) (k, targetLabel[k]!, null)]);
  if (k == null || !context.mounted) return;
  final t = await _ask(context, targetLabel[k]!, 'Target');
  if (t == null || !context.mounted) return;
  try {
    final v = num.tryParse(t.replaceAll(',', '').trim());
    if (v == null) throw ArgumentError('Write a number.');
    await s.save(newHealthTarget(k, v, s.clock(), s.newId()));
  } on ArgumentError catch (e) {
    if (context.mounted) toast(context, '${e.message}');
  }
}

// ------------------------------------------------------------------ bylaws

class BylawsPage extends StatelessWidget {
  const BylawsPage({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final laws = state.bylaws;
    return SubPage(
      title: 'Bylaws',
      search: SearchField(state: state, tab: 'bylaws'),
      kicker: '${laws.length} in force',
      children: [
        Panel(children: [Text('The board’s standing rules. They change only in the monthly review, on the website.', style: TextStyle(fontSize: 15, color: p.muted))]),
        if (laws.isEmpty) Panel(children: [Text('No bylaws yet.', style: TextStyle(color: p.muted, fontSize: 15))]),
        for (final b in laws)
          Panel(children: [
            Row(children: [
              Disc('${b.number}', bg: p.goldSoft, fg: p.gold, size: 36),
              const SizedBox(width: 10),
              Expanded(child: Text(b.title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: p.text))),
            ]),
            const SizedBox(height: 8),
            Text(b.text, style: TextStyle(fontSize: 15, color: p.text, height: 1.4)),
          ]),
      ],
    );
  }
}

// ------------------------------------------------------------------ reports

class ReportsPage extends StatelessWidget {
  const ReportsPage({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final s = state;
    final p = Pal.of(context);
    final now = s.clock();
    final month = monthOf(now);
    final latest = s.latest;
    final money = moneyLeft(latest, month);
    final need = necessity(latest, month);
    final total = need.needed + need.notNeeded + need.unanswered;
    final evenings = latestOf(s.reviews).where((r) => r.period == 'evening' && r.key.startsWith('$month-')).toList();
    final held = evenings.where((r) => r.status == 'done').length;
    final absent = evenings.where((r) => r.status == 'absent').length;
    final projects = s.projects.where((x) => x.status == 'active').toList();
    final behind = projects.where((x) => x.behind(now)).length;
    final w = weekSummary(s.healthLogs, now);
    final overPeople = s.people.where((x) => x.monthlyLimit != null && personMoney(latest, x.id, month).monthGave > x.monthlyLimit!).toList();
    final cats = byCategory(latest, month).entries.toList()..sort((a, b) => b.value.compareTo(a.value));
    final overLimit = latest.where((e) => e.kind == 'spend' && e.day.startsWith('$month-') && e.overReason != null).length;
    return SubPage(
      title: 'Reports',
      kicker: '${monthWords(month)} so far',
      children: [
        NumbersPanel(state: s, tab: 'reports'),
        Panel(children: [
          Line(lead: const Disc('₹'), title: money.budget == null ? rupees(money.spent) : '${rupees(money.spent)} of ${rupees(money.budget!)}', sub: 'Spent'),
          Line(lead: const Disc('✓'), title: total == 0 ? '—' : '${(need.needed * 100 / total).round()}%', sub: 'Of spending was needed'),
          Line(lead: const Disc('!'), title: '$overLimit', sub: 'Spends over a limit, each with a reason'),
          Line(lead: const Disc('◷'), title: '$held held · $absent absent', sub: 'Evening reviews this month'),
          Line(lead: const Disc('▤'), title: '$behind of ${projects.length}', sub: 'Projects behind'),
          Line(lead: const Disc('♥'), title: '${w.workouts} workouts · ${w.stepsPerDay} steps a day', sub: 'This week', divider: false),
        ]),
        if (cats.isNotEmpty)
          Panel(children: [
            const PanelHead('Where the money went'),
            for (final c in cats)
              InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () => openSpendChart(context, s, category: c.key),
                child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Expanded(child: Text(categoryLabel[c.key]!, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: p.text))),
                    Text(rupees(c.value), style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: p.text)),
                  ]),
                  const SizedBox(height: 4),
                  Bar(c.value / cats.first.value),
                ]),
                ),
              ),
          ]),
        if (overPeople.isNotEmpty)
          Panel(children: [
            const PanelHead('Over a person’s limit'),
            for (final x in overPeople)
              Line(lead: PersonDot(x), title: x.name, sub: 'Gave ${rupees(personMoney(latest, x.id, month).monthGave)} of ${rupees(x.monthlyLimit!)}', divider: x != overPeople.last),
          ]),
        Panel(children: [Text('Full reports and exports are on the website.', style: TextStyle(fontSize: 15, color: p.muted))]),
      ],
    );
  }
}
