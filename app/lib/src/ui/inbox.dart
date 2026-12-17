// The Inbox: what was shared from another app or written down, until it becomes a task, a planned
// time, a note or part of a project. The same as the website's Inbox tab.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../inbox.dart';
import '../share_door.dart';
import 'common.dart';
import 'home.dart';
import 'search.dart';
import 'theme.dart';

/// From Android's Share menu.
Future<void> keepShared(BuildContext context, AppState state, Shared s) => openSheet(context, InboxSheet(state: state, shared: s));

Future<void> _openLink(BuildContext context, AppState state, String url) async {
  var ok = false;
  try {
    ok = await state.door?.open(url) ?? false;
  } catch (_) {
    ok = false;
  }
  if (!ok && context.mounted) toast(context, 'The link could not be opened on this phone.');
}

class InboxPage extends StatefulWidget {
  const InboxPage({super.key, required this.state, this.show = 'new'});
  final AppState state;

  /// The list to start on: new, used or away.
  final String show;
  @override
  State<InboxPage> createState() => _InboxPageState();
}

class _InboxPageState extends State<InboxPage> {
  late String status = widget.show;
  String? idea;

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context), all = s.inbox;
    final shown = all.where((x) => x.item.status == status && (idea == null || x.item.idea == idea)).toList();
    return SubPage(
      title: 'Inbox',
      kicker: 'Links and ideas to use later',
      search: SearchField(state: s, tab: 'inbox'),
      fab: FloatingActionButton.extended(heroTag: 'keep', onPressed: () => openSheet(context, InboxSheet(state: s)), icon: const Icon(Icons.add), label: const Text('Keep something')),
      children: [
        chipRow([for (final x in inboxStatuses) (x, '${inboxStatusLabel[x]} ${all.where((i) => i.item.status == x).length}')], status, (v) => setState(() => status = v)),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: QuickButton('Idea for: ${ideaLabel[idea] ?? 'Anything'}', onPressed: () async {
            final v = await pickOne<String>(context, title: 'Idea for', current: idea ?? '', options: [('', 'Anything', null), for (final i in ideas) (i, ideaLabel[i]!, null)]);
            if (v != null) setState(() => idea = v.isEmpty ? null : v);
          }),
        ),
        const SizedBox(height: 10),
        if (shown.isEmpty)
          Panel(children: [
            Text(status == 'new' ? 'Nothing waiting. In any app, tap Share and pick PRFC Inbox, or tap “Keep something”.' : 'Nothing here.', style: TextStyle(color: p.muted, fontSize: 15)),
          ]),
        for (final x in shown) _ItemCard(key: ValueKey(x.item.id), state: s, i: x.item, since: x.since),
      ],
    );
  }
}

class _ItemCard extends StatelessWidget {
  const _ItemCard({super.key, required this.state, required this.i, required this.since});
  final AppState state;
  final InboxItem i;
  final String since;

  /// The new record first, then the item says what it became.
  Future<void> _turn(BuildContext context, String kind, {String? day, String? time}) => keepIt(context, () async {
        final s = state, now = s.clock();
        final e = newEntry(area: i.area, kind: kind, text: i.words.length > maxText ? i.title : i.words, day: day, time: time, now: now, id: s.newId());
        await s.save(e);
        await s.save(i.changed(now, {'status': 'used', 'madeId': e.id}));
      }, switch (kind) { 'task' => 'Now a task', 'note' => 'Now a note', _ => 'Planned' });

  Future<void> _plan(BuildContext context) async {
    final now = state.clock();
    final d = await showDatePicker(context: context, helpText: 'Which day?', initialDate: now, firstDate: now, lastDate: DateTime(now.year + 5));
    if (d == null || !context.mounted) return;
    final t = await showTimePicker(context: context, helpText: 'What time?', initialTime: const TimeOfDay(hour: 18, minute: 0));
    if (t == null || !context.mounted) return;
    String two(int n) => '$n'.padLeft(2, '0');
    await _turn(context, 'schedule', day: localDay(d), time: '${two(t.hour)}:${two(t.minute)}');
  }

  Future<void> _file(BuildContext context) async {
    final open = state.projects.where((x) => x.open).toList()..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
    if (open.isEmpty) return toast(context, 'No project yet. Make one in Projects first.');
    final id = await pickOne<String>(context, title: 'File under', current: i.projectId, options: [for (final x in open) (x.id, x.name, null)]);
    if (id == null || !context.mounted) return;
    await keepIt(context, () => state.save(i.changed(state.clock(), {'status': 'used', 'projectId': id})), 'Filed');
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), s = state;
    final project = s.projects.where((x) => x.id == i.projectId).firstOrNull;
    final under = [for (final t in i.tags) '#$t', if (project != null) 'Project: ${project.name}'].join('  ');
    void status(String to, String done) => keepIt(context, () => s.save(i.changed(s.clock(), {'status': to})), done);
    return Panel(children: [
      Row(children: [
        Expanded(
          child: Text([i.url == null ? 'Note' : sourceOf(i.url!), dayWords(localDay(DateTime.parse(since).toLocal()), localDay(s.clock())), areaLabel[i.area]!].join(' · '), style: TextStyle(fontSize: 14, color: p.muted)),
        ),
        if (i.idea != null) Tag(ideaLabel[i.idea]!, color: p.blueInk, bg: p.blueSoft),
      ]),
      if (i.url == null)
        Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(i.title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: p.text)))
      else
        _LinkLine(state: s, i: i, size: 17),
      if (i.note.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(i.note, style: TextStyle(fontSize: 15, color: p.text))),
      if (under.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(under, style: TextStyle(fontSize: 14, color: p.muted))),
      const SizedBox(height: 4),
      Wrap(spacing: 8, runSpacing: 8, children: [
        if (i.status == 'new') ...[
          QuickButton('Make a task', strong: true, onPressed: () => _turn(context, 'task')),
          QuickButton('Plan a time', onPressed: () => _plan(context)),
          QuickButton('Make a note', onPressed: () => _turn(context, 'note')),
          QuickButton('File under a project', onPressed: () => _file(context)),
        ],
        QuickButton('Edit', onPressed: () => openSheet(context, InboxSheet(state: s, edit: i))),
        if (i.status == 'new') QuickButton('Put away', onPressed: () => status('away', 'Put away')) else QuickButton('Back to New', onPressed: () => status('new', 'Back in New')),
      ]),
    ]);
  }
}

/// A kept link: opened only when it is tapped.
class _LinkLine extends StatelessWidget {
  const _LinkLine({required this.state, required this.i, this.size = 16});
  final AppState state;
  final InboxItem i;
  final double size;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Semantics(
      link: true,
      label: 'Open ${i.title}',
      excludeSemantics: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () => _openLink(context, state, i.url!),
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(children: [
            Expanded(child: Text(i.title, style: TextStyle(fontSize: size, fontWeight: FontWeight.w800, color: p.blueInk, decoration: TextDecoration.underline, decorationColor: p.blueInk))),
            const SizedBox(width: 8),
            Icon(Icons.open_in_new, size: 20, color: p.blueInk),
          ]),
        ),
      ),
    );
  }
}

/// On a project's card: what was filed under it.
class FiledLinks extends StatelessWidget {
  const FiledLinks({super.key, required this.state, required this.projectId});
  final AppState state;
  final String projectId;
  @override
  Widget build(BuildContext context) {
    final mine = [for (final x in state.inbox) if (x.item.projectId == projectId) x.item];
    if (mine.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      sheetLabel(context, 'FROM THE INBOX'),
      for (final i in mine)
        if (i.url == null) Text(i.title, style: TextStyle(fontSize: 16, color: Pal.of(context).text)) else _LinkLine(state: state, i: i),
    ]);
  }
}

/// Keeps something new ([shared] fills it in), or changes what was kept.
class InboxSheet extends StatefulWidget {
  const InboxSheet({super.key, required this.state, this.shared, this.edit});
  final AppState state;
  final Shared? shared;
  final InboxItem? edit;
  @override
  State<InboxSheet> createState() => _InboxSheetState();
}

class _InboxSheetState extends State<InboxSheet> {
  late final old = widget.edit;
  late final given = widget.shared == null ? null : readShared(widget.shared!.text, widget.shared!.subject);

  /// Written by hand: one box, read when it is kept.
  late final bool byHand = old == null && given == null;
  final box = TextEditingController();
  late final title = TextEditingController(text: old?.title ?? given?.title ?? '');
  late final note = TextEditingController(text: old?.note ?? given?.note ?? '');
  late final tags = TextEditingController(text: old?.tags.join(', ') ?? '');
  late String? idea = old?.idea;
  late String area = old?.area ?? 'personal';
  String error = '';
  bool busy = false;

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    if (busy) return;
    final s = widget.state, now = s.clock();
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final before = old;
      if (before != null) {
        await s.save(before.changed(now, {'title': title.text, 'note': note.text, 'idea': idea, 'tags': readTags(tags.text), 'area': area}));
      } else {
        final r = byHand ? readShared(box.text) : (title: title.text, url: given!.url, note: note.text);
        await s.save(InboxItem.fresh(title: r.title, url: r.url, note: r.note, idea: idea, tags: readTags(tags.text), area: area, now: now, id: s.newId()));
      }
      doneFeel();
      if (!mounted) return;
      toast(context, before == null ? 'Kept in the Inbox' : 'Saved');
      Navigator.of(context).pop();
    } catch (e) {
      if (mounted) {
        setState(() {
          error = whyNot(e);
          busy = false;
        });
      }
    }
  }

  Widget _read(BuildContext context, String? url, String? words) {
    if (url == null) return const SizedBox.shrink();
    final p = Pal.of(context), seen = old == null ? sameLink(widget.state.inbox, url) : null;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text([sourceOf(url), ?words].join(' · '), style: TextStyle(fontSize: 14, color: p.muted)),
        if (seen != null) Text('Already in the Inbox (${inboxStatusLabel[seen.status]})', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.text)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return SheetBody(old != null ? 'Change it' : (byHand ? 'Keep something' : 'Keep it in the Inbox'), [
      if (byHand) ...[
        Field(box, 'Paste a link, or write anything', lines: 3),
        ListenableBuilder(
          listenable: box,
          builder: (context, _) {
            final r = readShared(box.text);
            return _read(context, r.url, r.title);
          },
        ),
      ] else ...[
        Field(title, 'Title'),
        _read(context, old?.url ?? given?.url, null),
        const SizedBox(height: 10),
        Field(note, 'Note (optional)', lines: 2),
      ],
      sheetLabel(context, 'IDEA FOR'),
      chipRow<String?>([for (final i in ideas) (i, ideaLabel[i]!)], idea, (v) => setState(() => idea = v == idea ? null : v)),
      const SizedBox(height: 12),
      Field(tags, 'Tags, like garden, diy (optional)', plain: true),
      sheetLabel(context, 'AREA'),
      chipRow([for (final a in areas) (a, areaLabel[a]!)], area, (v) => setState(() => area = v)),
      const SizedBox(height: 10),
      Text('Only the link and your words are kept, sealed. Videos are not downloaded.', style: TextStyle(fontSize: 14, color: p.muted)),
      ErrorText(error),
      const SizedBox(height: 14),
      FilledButton(onPressed: busy ? null : _save, child: Text(old == null ? 'Keep it' : 'Save the change')),
      TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
    ]);
  }
}
