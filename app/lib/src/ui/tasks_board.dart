// The tasks board, like a work tracker (owner 2026-12-16): All, then a column for each status
// (Backlog, Todo, In progress, Blocked, Done, Cancelled). With a project it shows only its work. On the phone one column fills the screen and you swipe between
// them; each card shows its T-number, priority, due day and label as chips that open a picker.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../model.dart';
import '../tasks.dart';
import '../views.dart';
import 'common.dart';
import 'labels.dart';
import 'on_top.dart';
import 'search.dart';
import 'theme.dart';

const statusIcon = {'backlog': '◌', 'todo': '○', 'progress': '◐', 'blocked': '■', 'done': '●', 'cancelled': '⊘'};
const statusColour = {'backlog': Color(0xFF8A94A6), 'todo': Color(0xFF5B6575), 'progress': Color(0xFFD97706), 'blocked': Color(0xFF8E24AA), 'done': Color(0xFF1E8E3E), 'cancelled': Color(0xFFC5221F)};
const priorityColour = {'urgent': Color(0xFFC5221F), 'high': Color(0xFFD97706), 'medium': Color(0xFFB08900), 'low': Color(0xFF2F6FB5), 'none': Color(0xFF8A94A6)};

/// Signal bars for priority (urgent is a filled square with "!").
class PriorityMark extends StatelessWidget {
  const PriorityMark(this.priority, {super.key});
  final String priority;
  @override
  Widget build(BuildContext context) {
    final c = priorityColour[priority]!;
    if (priority == 'urgent') {
      return Container(
        width: 20,
        height: 20,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(5)),
        child: const Text('!', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 14, height: 1)),
      );
    }
    final n = switch (priority) { 'high' => 3, 'medium' => 2, 'low' => 1, _ => 0 };
    return SizedBox(
      width: 20,
      height: 20,
      child: Row(crossAxisAlignment: CrossAxisAlignment.end, mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
        for (var i = 0; i < 3; i++)
          Container(width: 4, height: 6.0 + i * 5, decoration: BoxDecoration(color: i < n ? c : c.withValues(alpha: .25), borderRadius: BorderRadius.circular(2))),
      ]),
    );
  }
}

class TasksBoardPage extends StatefulWidget {
  const TasksBoardPage({super.key, required this.state, this.projectId});
  final AppState state;

  /// Only this project's work items (D21).
  final String? projectId;
  @override
  State<TasksBoardPage> createState() => _TasksBoardPageState();
}

class _TasksBoardPageState extends State<TasksBoardPage> {
  // All is first; a project opens on All, the whole board on Todo.
  static const tabs = ['all', ...taskStatuses];
  late int column = widget.projectId == null ? tabs.indexOf('todo') : 0;
  late final pages = PageController(initialPage: column);
  String filter = 'all';
  String? label, priority;
  final tabKeys = [for (final _ in tabs) GlobalKey()];

  /// Keeps the chosen tab on the screen, also after a swipe.
  void _showTab() => WidgetsBinding.instance.addPostFrameCallback((_) {
        final c = tabKeys[column].currentContext;
        if (c != null && c.mounted) Scrollable.ensureVisible(c, alignment: 0.5, duration: const Duration(milliseconds: 200));
      });

  @override
  void initState() {
    super.initState();
    _showTab();
  }

  @override
  void dispose() {
    pages.dispose();
    super.dispose();
  }

  void _jump(int i) {
    tapFeel();
    setState(() => column = i);
    pages.animateToPage(i, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final project = s.projects.where((x) => x.id == widget.projectId).firstOrNull;
    final latest = s.latest.where((e) => (widget.projectId == null || e.projectId == widget.projectId) && (filter == 'all' || e.area == filter || e.area == 'both') && (label == null || e.allLabels.contains(label)) && (priority == null || (e.priority ?? 'none') == priority)).toList();
    final used = {for (final e in s.latest) if (e.kind == 'task') ...e.allLabels}.toList()..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    final only = [?label, if (priority != null) priorityLabel[priority]!].join(' · ');
    final byStatus = board(latest);
    final cols = {'all': [for (final x in taskStatuses) ...byStatus[x]!], ...byStatus};
    // A new task cannot start as blocked: that needs a reason.
    final newStatus = const ['all', 'blocked'].contains(tabs[column]) ? 'todo' : tabs[column];
    final refs = s.taskNumbers;
    final open = openStatuses.fold<int>(0, (n, x) => n + cols[x]!.length);
    return Scaffold(
      appBar: AppBar(toolbarHeight: 60, leading: const BackButton(), title: Text(project?.name ?? 'Tasks board', style: const TextStyle(fontWeight: FontWeight.w800))),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'newtask',
        onPressed: () => editTask(context, s, null, status: newStatus, area: filter != 'all' ? filter : (project?.area ?? 'both'), projectId: widget.projectId),
        icon: const Icon(Icons.add),
        label: Text('New task in ${statusLabel[newStatus]}'),
      ),
      body: Column(children: [
        Padding(padding: const EdgeInsets.symmetric(horizontal: 14), child: SearchField(state: s, tab: 'tasks')),
        // One line until it is opened: the board keeps the screen.
        if (widget.projectId == null)
          Flexible(flex: 0, child: ConstrainedBox(constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.4), child: SingleChildScrollView(padding: const EdgeInsets.symmetric(horizontal: 14), child: OnTopPanel(state: s, tab: 'tasks', few: 0)))),
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 0, 14, 6),
          child: Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Padding(padding: const EdgeInsets.only(right: 4), child: Text('$open open', style: TextStyle(fontSize: 15, color: p.muted, fontWeight: FontWeight.w600))),
            for (final (v, l) in [('all', 'All'), ('professional', 'Work'), ('personal', 'Personal')])
              Padding(
                padding: EdgeInsets.zero,
                child: ChoiceChip(
                  label: Text(l),
                  selected: filter == v,
                  showCheckmark: false,
                  onSelected: (_) {
                    tapFeel();
                    setState(() => filter = v);
                  },
                ),
              ),
            ChoiceChip(
              avatar: const Icon(Icons.filter_list, size: 18),
              label: Text(only.isEmpty ? 'Filter' : only),
              selected: only.isNotEmpty,
              showCheckmark: false,
              onSelected: (_) async {
                tapFeel();
                final v = await pickOne<String>(context, title: 'Show only', current: label != null ? 'l$label' : 'p$priority', options: [
                  for (final (i, v) in s.views.indexed) ('v$i', v.name, const Icon(Icons.bookmark_outline)),
                  ('', 'Everything', const Icon(Icons.clear_all)),
                  ('save', 'Save what is shown as a view', const Icon(Icons.bookmark_add_outlined)),
                  if (s.views.isNotEmpty) ('drop', 'Take away a saved view', const Icon(Icons.bookmark_remove_outlined)),
                  for (final x in priorities) ('p$x', x == 'none' ? 'No priority' : '${priorityLabel[x]} priority', PriorityMark(x)),
                  for (final x in used) ('l$x', x, Icon(Icons.label, color: labelColour(s.labels.colourOf(x)))),
                  ('manage', 'Manage labels', const Icon(Icons.edit_outlined)),
                ]);
                if (v == null || !context.mounted) return;
                if (v == 'manage') {
                  openSheet(context, LabelsSheet(state: s));
                  return;
                }
                if (v == 'save') {
                  final name = await _nameView(context);
                  if (name == null || !context.mounted) return;
                  try {
                    await s.setViews(addView(s.views, (name: name, area: filter, label: label ?? '', priority: priority ?? '', status: tabs[column])));
                    if (context.mounted) toast(context, 'View saved. It is in Filter.');
                  } on ArgumentError catch (e) {
                    if (context.mounted) toast(context, '${e.message}');
                  }
                  return;
                }
                if (v == 'drop') {
                  final i = await pickOne<int>(context, title: 'Take away which view?', options: [for (final (i, v) in s.views.indexed) (i, v.name, null)]);
                  if (i != null) await s.setViews([...s.views]..removeAt(i));
                  return;
                }
                if (v.startsWith('v')) {
                  final view = s.views[int.parse(v.substring(1))];
                  setState(() {
                    filter = view.area;
                    label = view.label.isEmpty ? null : view.label;
                    priority = view.priority.isEmpty ? null : view.priority;
                  });
                  _jump(tabs.indexOf(view.status));
                  return;
                }
                // Both can be on: a label and a priority.
                setState(() {
                  if (v.isEmpty) label = priority = null;
                  if (v.startsWith('p')) priority = v.substring(1);
                  if (v.startsWith('l')) label = v.substring(1);
                });
              },
            ),
          ]),
        ),
        SizedBox(
          height: 56,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(children: [
              for (var i = 0; i < tabs.length; i++)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                  key: tabKeys[i],
                  child: Semantics(
                    selected: column == i,
                    button: true,
                    child: InkWell(
                      borderRadius: BorderRadius.circular(999),
                      onTap: () => _jump(i),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: column == i ? p.surface : Colors.transparent,
                          border: Border.all(color: column == i ? (statusColour[tabs[i]] ?? p.blue) : p.line, width: column == i ? 2 : 1),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          i == 0 ? 'All  ${cols['all']!.length}' : '${statusIcon[tabs[i]]} ${statusLabel[tabs[i]]}  ${cols[tabs[i]]!.length}',
                          style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: column == i ? p.text : p.muted),
                        ),
                      ),
                    ),
                  ),
                ),
            ]),
          ),
        ),
        Expanded(
          child: PageView(
            controller: pages,
            onPageChanged: (i) {
              setState(() => column = i);
              _showTab();
            },
            children: [
              for (final st in tabs)
                ListView(
                  padding: const EdgeInsets.fromLTRB(14, 6, 14, 96),
                  children: [
                    if (cols[st]!.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 30),
                        child: Text(st == 'all' ? 'Nothing here yet.' : 'Nothing in ${statusLabel[st]}.', textAlign: TextAlign.center, style: TextStyle(color: p.muted, fontSize: 15)),
                      ),
                    for (final e in cols[st]!) TaskCard(state: s, entry: e, ref: refs[e.id] ?? ''),
                  ],
                ),
            ],
          ),
        ),
      ]),
    );
  }
}

class TaskCard extends StatelessWidget {
  const TaskCard({super.key, required this.state, required this.entry, required this.ref});
  final AppState state;
  final Entry entry;
  final String ref;

  Future<void> _change(BuildContext context, Entry next, String message) async {
    final before = entry;
    await state.save(next);
    if (!context.mounted) return;
    toast(context, message, undo: () {
      state.save(updateTask(next, state.clock(),
          status: taskStatus(before), priority: before.priority ?? 'none', due: before.due, clearDue: before.due == null, labels: before.allLabels, blockedReason: before.blockedReason, projectId: before.projectId, clearProject: before.projectId == null));
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final st = taskStatus(entry);
    final pr = entry.priority ?? 'none';
    final today = localDay(state.clock());
    final late = entry.due != null && entry.due!.compareTo(today) < 0 && openStatuses.contains(st);
    Widget chip(String text, VoidCallback onTap, {Widget? lead, Color? colour, String? semantic}) => Semantics(
          button: true,
          label: semantic,
          excludeSemantics: semantic != null,
          child: InkWell(
            borderRadius: BorderRadius.circular(999),
            onTap: onTap,
            child: Padding(
              // 7 + 34 + 7 = a 48 px target around a small chip
              padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 7),
              child: Container(
                height: 34,
                padding: const EdgeInsets.symmetric(horizontal: 10),
                decoration: BoxDecoration(border: Border.all(color: p.line), borderRadius: BorderRadius.circular(999)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (lead != null) ...[lead, const SizedBox(width: 6)],
                  Text(text, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: colour ?? p.text)),
                ]),
              ),
            ),
          ),
        );
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(radius),
        onTap: () => editTask(context, state, entry),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 10, 6),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text(ref, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: p.muted)),
              const SizedBox(width: 8),
              PriorityMark(pr),
              const Spacer(),
              areaTag(context, entry.area),
            ]),
            const SizedBox(height: 6),
            Text(entry.text,
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: st == 'done' || st == 'cancelled' ? p.muted : p.text, decoration: st == 'cancelled' ? TextDecoration.lineThrough : null)),
            if (entry.blockedReason != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Blocked: ${entry.blockedReason}', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.red))),
            if (entry.allLabels.isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 6), child: Wrap(spacing: 6, runSpacing: 6, children: [for (final l in entry.allLabels) LabelChip(l, state.labels)])),
            Wrap(children: [
              chip(statusLabel[st]!, () async {
                final v = await pickOne<String>(context, title: 'Status of $ref', current: st, options: [
                  for (final x in taskStatuses) (x, statusLabel[x]!, Text(statusIcon[x]!, style: TextStyle(fontSize: 18, color: statusColour[x]))),
                ]);
                if (v == null || v == st || !context.mounted) return;
                final why = v == 'blocked' ? await askBlocked(context) : null;
                if ((v == 'blocked' && why == null) || !context.mounted) return;
                _change(context, updateTask(entry, state.clock(), status: v, blockedReason: why), 'Moved to ${statusLabel[v]}');
              }, lead: Text(statusIcon[st]!, style: TextStyle(color: statusColour[st], fontSize: 15)), semantic: 'Status of $ref: ${statusLabel[st]}'),
              chip(priorityLabel[pr]!, () async {
                final v = await pickOne<String>(context, title: 'Priority of $ref', current: pr, options: [for (final x in priorities) (x, priorityLabel[x]!, PriorityMark(x))]);
                if (v != null && v != pr && context.mounted) _change(context, updateTask(entry, state.clock(), priority: v), 'Priority: ${priorityLabel[v]}');
              }, lead: PriorityMark(pr), semantic: 'Priority of $ref: ${priorityLabel[pr]}'),
              chip(entry.due == null ? 'Due day' : dayWords(entry.due!, today), () async {
                final v = await pickDue(context, entry.due, today);
                if (v == null || !context.mounted) return;
                _change(context, v.isEmpty ? updateTask(entry, state.clock(), clearDue: true) : updateTask(entry, state.clock(), due: v), v.isEmpty ? 'Due day removed' : 'Due ${dayWords(v, today)}');
              }, lead: Icon(Icons.event, size: 16, color: late ? p.red : p.muted), colour: late ? p.red : (entry.due == null ? p.muted : null), semantic: 'Due day of $ref: ${entry.due ?? 'none'}'),
              chip('Labels', () async {
                final v = await pickLabels(context, state, title: 'Labels of $ref', current: entry.allLabels);
                if (v == null || !context.mounted) return;
                _change(context, updateTask(entry, state.clock(), labels: v), v.isEmpty ? 'Labels removed' : 'Labels: ${v.join(', ')}');
              }, lead: const Icon(Icons.label_outline, size: 16), colour: entry.label == null ? p.muted : null, semantic: 'Labels of $ref: ${entry.allLabels.isEmpty ? 'none' : entry.allLabels.join(', ')}'),
            ]),
          ]),
        ),
      ),
    );
  }
}

/// What is blocking it, or null when closed or left empty.
Future<String?> askBlocked(BuildContext context) async {
  final t = TextEditingController();
  final v = await showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('What is blocking it?'),
      content: Field(t, 'The reason', lines: 2, autofocus: true, maxLength: maxBlocked),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(t.text.trim()), child: const Text('Save as blocked')),
      ],
    ),
  );
  if (v == null) return null;
  if (v.isEmpty && context.mounted) toast(context, 'Say what is blocking it.');
  return v.isEmpty ? null : v;
}

/// Returns a YYYY-MM-DD day, '' to remove the due day, or null when closed.
Future<String?> pickDue(BuildContext context, String? current, String today) async {
  final v = await pickOne<String>(context, title: 'Due day', current: current ?? '', options: [
    (today, 'Today', const Icon(Icons.today)),
    (nextDay(today), 'Tomorrow', const Icon(Icons.event)),
    (localDay(DateTime.parse('${today}T12:00:00').add(const Duration(days: 7))), 'In a week', const Icon(Icons.date_range)),
    ('pick', 'Pick a day…', const Icon(Icons.calendar_month)),
    ('', 'No due day', const Icon(Icons.event_busy)),
  ]);
  if (v != 'pick' || !context.mounted) return v;
  final d = await showDatePicker(context: context, initialDate: DateTime.parse('${current ?? today}T12:00:00'), firstDate: DateTime(2020), lastDate: DateTime(2100));
  return d == null ? null : localDay(d);
}

/// The full task: words, status, priority, due day, label, area. [entry] null makes a new task.
Future<void> editTask(BuildContext context, AppState s, Entry? entry, {String status = 'todo', String area = 'both', String? projectId}) {
  tapFeel();
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _TaskSheet(state: s, entry: entry, status: status, area: area, projectId: projectId),
  );
}

class _TaskSheet extends StatefulWidget {
  const _TaskSheet({required this.state, required this.entry, required this.status, required this.area, this.projectId});
  final AppState state;
  final Entry? entry;
  final String status, area;
  final String? projectId;
  @override
  State<_TaskSheet> createState() => _TaskSheetState();
}

class _TaskSheetState extends State<_TaskSheet> {
  late final text = TextEditingController(text: widget.entry?.text ?? '');
  late final notes = TextEditingController(text: widget.entry?.notes ?? '');
  late String status = widget.entry == null ? widget.status : taskStatus(widget.entry!);
  late String priority = widget.entry?.priority ?? 'none';
  late String? due = widget.entry?.due;
  late List<String> labels = widget.entry?.allLabels ?? const [];
  late String area = widget.entry?.area ?? widget.area;
  late String? projectId = widget.entry == null ? widget.projectId : widget.entry!.projectId;
  late String? blocked = widget.entry?.blockedReason;
  String error = '';
  bool busy = false;

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final s = widget.state;
    final now = s.clock();
    setState(() => error = '');
    try {
      final e = widget.entry;
      final next = e == null
          ? newEntry(area: area, kind: 'task', text: text.text, now: now, id: s.newId(), status: status, priority: priority == 'none' ? null : priority, due: due, label: labels.firstOrNull, blockedReason: blocked, projectId: projectId)
          : updateTask(e, now, text: text.text, status: status, priority: priority, due: due, clearDue: due == null, labels: labels, notes: notes.text, blockedReason: blocked, projectId: projectId, clearProject: projectId == null);
      setState(() => busy = true);
      await s.save(next);
      // A new task is written with one label; the others come with its second version.
      if (e == null && (labels.length > 1 || notes.text.trim().isNotEmpty)) await s.save(updateTask(next, now, labels: labels, notes: notes.text));
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } on ArgumentError catch (e) {
      setState(() {
        error = '${e.message}';
        busy = false;
      });
    }
  }

  Widget _row(String label, String value, Widget lead, VoidCallback onTap) => Line(lead: SizedBox(width: 28, child: Center(child: lead)), title: value, sub: label, onTap: onTap, trailing: const Icon(Icons.expand_more));

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final today = localDay(widget.state.clock());
    final List<Project> choices = widget.state.projects.where((x) => x.open || x.id == projectId).toList()..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
    final ref = widget.entry == null ? 'New task' : (widget.state.taskNumbers[widget.entry!.id] ?? 'Task');
    return Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text(ref, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: p.text)),
          const SizedBox(height: 10),
          Field(text, 'The task', lines: 2, autofocus: widget.entry == null, maxLength: maxText),
          _row('Status', statusLabel[status]!, Text(statusIcon[status]!, style: TextStyle(fontSize: 18, color: statusColour[status])), () async {
            final v = await pickOne<String>(context, title: 'Status', current: status, options: [for (final x in taskStatuses) (x, statusLabel[x]!, Text(statusIcon[x]!, style: TextStyle(fontSize: 18, color: statusColour[x])))]);
            if (v == null || !context.mounted) return;
            final why = v == 'blocked' ? await askBlocked(context) : null;
            if ((v == 'blocked' && why == null) || !mounted) return;
            setState(() {
              status = v;
              blocked = why;
            });
          }),
          if (status == 'blocked' && blocked != null) Padding(padding: const EdgeInsets.only(left: 40, bottom: 6), child: Text('Blocked: $blocked', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.red))),
          _row('Priority', priorityLabel[priority]!, PriorityMark(priority), () async {
            final v = await pickOne<String>(context, title: 'Priority', current: priority, options: [for (final x in priorities) (x, priorityLabel[x]!, PriorityMark(x))]);
            if (v != null) setState(() => priority = v);
          }),
          _row('Due day', due == null ? 'None' : dayWords(due!, today), const Icon(Icons.event), () async {
            final v = await pickDue(context, due, today);
            if (v != null) setState(() => due = v.isEmpty ? null : v);
          }),
          _row('Labels', labels.isEmpty ? 'None' : labels.join(', '), const Icon(Icons.label_outline), () async {
            final v = await pickLabels(context, widget.state, title: 'Labels', current: labels);
            if (v != null && mounted) setState(() => labels = v);
          }),
          if (choices.isNotEmpty)
            _row('Project', choices.where((x) => x.id == projectId).firstOrNull?.name ?? 'None', const Icon(Icons.flag_outlined), () async {
              final v = await pickOne<String>(context, title: 'Project', current: projectId ?? '', options: [('', 'No project', null), for (final x in choices) (x.id, x.name, const Icon(Icons.flag_outlined))]);
              if (v != null) setState(() => projectId = v.isEmpty ? null : v);
            }),
          if (widget.entry == null)
            _row('Area', areaLabel[area]!, const Icon(Icons.layers_outlined), () async {
              final v = await pickOne<String>(context, title: 'Area', current: area, options: [for (final a in areas) (a, areaLabel[a]!, null)]);
              if (v != null) setState(() => area = v);
            }),
          const SizedBox(height: 8),
          Field(notes, 'Notes', lines: 3, maxLength: maxText),
          ErrorText(error),
          const SizedBox(height: 14),
          FilledButton(onPressed: busy ? null : _save, child: Text(busy ? 'Saving…' : (widget.entry == null ? 'Add task' : 'Save changes'))),
          if (widget.entry != null) ...[
            const SizedBox(height: 16),
            Text('History', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: p.text)),
            for (final h in taskHistory(widget.state.entries, widget.entry!.id))
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text('${dayWords(localDay(DateTime.parse(h.at).toLocal()), today)}: ${h.words}', style: TextStyle(fontSize: 15, color: p.muted)),
              ),
          ],
        ]),
      ),
    );
  }
}

/// Asks for the name of a view; null when it is left.
Future<String?> _nameView(BuildContext context) => showDialog<String>(context: context, builder: (_) => const _ViewName());

class _ViewName extends StatefulWidget {
  const _ViewName();
  @override
  State<_ViewName> createState() => _ViewNameState();
}

class _ViewNameState extends State<_ViewName> {
  final name = TextEditingController();
  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Name of the view'),
        content: TextField(controller: name, autofocus: true, maxLength: maxViewName, decoration: const InputDecoration(hintText: 'Site work')),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(context).pop(name.text), child: const Text('Save')),
        ],
      );
}
