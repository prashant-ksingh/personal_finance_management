// Pending (owner 2026-12-17, D23): what is still open between him and others, and his personal
// tasks. A row opens everything about it; a payment also goes into Finance.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../model.dart';
import '../parts.dart';
import '../pending.dart';
import 'common.dart';
import 'on_top.dart';
import 'home.dart';
import 'search.dart';
import 'tasks_board.dart';
import 'theme.dart';

const _tabs = {'all': 'All', 'mine': 'I owe', 'theirs': 'Owed to me', 'promises': 'Promises', 'tasks': 'Tasks', 'closed': 'Settled'};

class PendingPage extends StatefulWidget {
  const PendingPage({super.key, required this.state});
  final AppState state;
  @override
  State<PendingPage> createState() => _PendingPageState();
}

class _PendingPageState extends State<PendingPage> {
  String tab = 'all';

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final today = localDay(s.clock());
    final open = openPending(s.pending);
    final tasks = pendingTasks(s.latest);
    final groups = {
      'all': open,
      'mine': open.where((x) => x.side == 'mine' && x.amount != null).toList(),
      'theirs': open.where((x) => x.side == 'theirs' && x.amount != null).toList(),
      'promises': open.where((x) => x.amount == null).toList(),
      'tasks': <Pending>[],
      'closed': closedPending(s.pending),
    };
    final withTasks = tab == 'all' || tab == 'tasks';
    int count(String t) => groups[t]!.length + (t == 'all' || t == 'tasks' ? tasks.length : 0);
    final total = owed(s.pending);
    String? nameOf(String? id) => s.people.where((x) => x.id == id).firstOrNull?.name;
    String due(String? d) => d == null ? 'no date' : (d.compareTo(today) < 0 ? 'late: ${dayWords(d, today)}' : 'due ${dayWords(d, today)}');

    return SubPage(
      title: 'Pending',
      search: SearchField(state: s, tab: 'pending'),
      kicker: 'You owe ${rupees(total.mine)} · owed to you ${rupees(total.theirs)}',
      fab: FloatingActionButton.extended(heroTag: 'newpending', onPressed: () => openSheet(context, PendingForm(state: s)), icon: const Icon(Icons.add), label: const Text('Add')),
      children: [
        OnTopPanel(state: s, tab: 'pending'),
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: chipRow([for (final t in _tabs.keys) (t, '${_tabs[t]} ${count(t)}')], tab, (v) => setState(() => tab = v)),
        ),
        Panel(children: [
          if (count(tab) == 0) Text(tab == 'closed' ? 'Nothing settled yet.' : 'Nothing pending here.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final x in groups[tab]!)
            Line(
              lead: Disc(x.amount == null ? '✓' : '₹', bg: x.lateOn(today) ? p.redSoft : p.blueSoft, fg: x.lateOn(today) ? p.red : p.blueInk),
              title: x.title,
              sub: [x.kindWords, ?nameOf(x.personId), if (x.status == 'open') due(x.due) else x.status == 'done' ? 'settled' : 'dropped'].join(' · '),
              trailing: x.amount == null ? null : Text(rupees(x.status == 'open' ? x.left : x.amount!), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: x.lateOn(today) ? p.red : p.text)),
              onTap: () => openSheet(context, PendingSheet(state: s, id: x.id)),
              divider: x != groups[tab]!.last || (withTasks && tasks.isNotEmpty),
            ),
          if (withTasks)
            for (final e in tasks)
              Line(
                lead: Disc('☑', bg: p.soft, fg: p.muted),
                title: e.text,
                sub: ['Task', due(e.due), if (e.blockedReason != null) 'blocked: ${e.blockedReason}'].join(' · '),
                onTap: () => editTask(context, s, e),
                divider: e != tasks.last,
              ),
        ]),
      ],
    );
  }
}

/// One pending item: everything about it, and what can be done.
class PendingSheet extends StatefulWidget {
  const PendingSheet({super.key, required this.state, required this.id});
  final AppState state;
  final String id;
  @override
  State<PendingSheet> createState() => _PendingSheetState();
}

class _PendingSheetState extends State<PendingSheet> {
  /// facts, edit, pay or drop.
  String mode = 'facts';

  Future<void> _set(Pending x, String status, String done) async {
    final ok = await keepIt(context, () => widget.state.save(x.withStatus(status, widget.state.clock())), done);
    if (ok && mounted) setState(() => mode = 'facts');
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.state,
        builder: (context, _) {
          final s = widget.state;
          final p = Pal.of(context);
          final today = localDay(s.clock());
          final x = latestOf(s.pending).where((y) => y.id == widget.id).firstOrNull;
          if (x == null) return const SizedBox.shrink(); // locked while the sheet was open
          void back() => setState(() => mode = 'facts');
          if (mode == 'edit') return PendingForm(state: s, item: x, done: back);
          if (mode == 'pay') return _PayForm(state: s, item: x, done: back);
          final isMoney = x.amount != null;
          if (mode == 'drop') {
            return SheetBody(isMoney ? 'Write off ${rupees(x.left)}?' : 'Drop this promise?', [
              Text('It moves to Settled as dropped, and can be opened again.', style: TextStyle(fontSize: 16, color: p.text)),
              const SizedBox(height: 16),
              Row(children: [
                Expanded(child: OutlinedButton(onPressed: back, child: const Text('Cancel'))),
                const SizedBox(width: 10),
                Expanded(child: FilledButton(onPressed: () => _set(x, 'dropped', isMoney ? 'Written off' : 'Dropped'), child: Text(isMoney ? 'Write it off' : 'Drop it'))),
              ]),
            ]);
          }
          final rows = [
            ('Kind', x.kindWords),
            if (isMoney) ...[('Amount', rupees(x.amount!)), ('Paid so far', rupees(x.paid)), ('Left', rupees(x.left))],
            if (showPeople) ('Person', s.people.where((y) => y.id == x.personId).firstOrNull?.name ?? 'Nobody'),
            (isMoney ? 'Given on' : 'Promised on', dayWords(x.day, today)),
            ('Due', x.due == null ? 'No date' : '${dayWords(x.due!, today)}${x.lateOn(today) ? ', passed' : ''}'),
            if (isMoney) ('Paid by', methodLabel[x.method] ?? 'Not written'),
            ('Reason', x.why ?? 'Not written'),
            ('Decision', s.decisions.where((y) => y.id == x.decisionId).firstOrNull?.title ?? 'None'),
            ('Notes', x.notes ?? 'None'),
            ('Area', areaLabel[x.area]!),
            if (x.status != 'open') ('Status', x.status == 'done' ? 'Settled' : 'Dropped'),
          ];
          return SheetBody(x.title, [
            for (final (k, v) in rows)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(width: 108, child: Text(k, style: TextStyle(fontSize: 15, color: p.muted))),
                  Expanded(child: Text(v, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: p.text))),
                ]),
              ),
            Text('Proof (screenshots, chats) opens on the website.', style: TextStyle(fontSize: 14, color: p.muted)),
            const SizedBox(height: 12),
            if (x.status == 'open')
              FilledButton(
                onPressed: () => isMoney ? setState(() => mode = 'pay') : _set(x, 'done', 'Settled'),
                child: Text(isMoney ? 'Record a payment' : (x.side == 'mine' ? 'I did it' : 'They did it')),
              )
            else
              FilledButton(onPressed: () => _set(x, 'open', 'Open again'), child: const Text('Open again')),
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 8, children: [
              QuickButton('Edit', onPressed: () => setState(() => mode = 'edit')),
              if (x.status == 'open') QuickButton(isMoney ? 'Write it off' : 'Drop it', onPressed: () => setState(() => mode = 'drop')),
            ]),
          ]);
        },
      );
}

/// A part or all of it; the same money also goes into Finance, so nothing is typed twice.
class _PayForm extends StatefulWidget {
  const _PayForm({required this.state, required this.item, required this.done});
  final AppState state;
  final Pending item;
  final VoidCallback done;
  @override
  State<_PayForm> createState() => _PayFormState();
}

class _PayFormState extends State<_PayForm> {
  late final amount = TextEditingController(text: formatRupees(widget.item.left).replaceFirst('₹', ''));
  String method = '';
  bool finance = true, busy = false;

  /// The payment is saved, its Finance entry is not: Save tries only that again.
  Entry? rest;
  String error = '';

  @override
  void dispose() {
    amount.dispose();
    super.dispose();
  }

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final v = parseRupees(amount.text);
    if (v == null || v == 0) return setState(() => error = 'Write the amount in rupees.');
    final s = widget.state, now = s.clock();
    try {
      if (rest == null) {
        final next = widget.item.paidBack(v, now);
        final entry = finance ? widget.item.paymentEntry(v, method.isEmpty ? null : method, now, s.newId()) : null;
        setState(() => busy = true);
        await s.save(next);
        rest = entry;
      }
      if (rest != null) await s.save(rest!);
      doneFeel();
      if (mounted) widget.done();
    } catch (e) {
      if (mounted) {
        setState(() {
          error = rest == null ? whyNot(e) : 'The payment is saved, but not in Finance yet. Press Save payment to try that again.';
          busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final x = widget.item;
    final can = x.side == 'mine' || x.personId != null;
    return SheetBody('Record a payment', [
      Field(amount, 'Amount (₹)', number: true),
      sheetLabel(context, 'Paid by'),
      chipRow([('', 'Not written'), for (final m in methods) (m, methodLabel[m]!)], method, (v) => setState(() => method = v)),
      const SizedBox(height: 8),
      if (can)
        SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Also write it in Finance'), value: finance, onChanged: (v) => setState(() => finance = v))
      else
        Text('Name the person (Edit) to also write it in Finance.', style: TextStyle(fontSize: 15, color: Pal.of(context).muted)),
      ErrorText(error),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: widget.done, child: const Text('Cancel'))),
        const SizedBox(width: 10),
        Expanded(child: FilledButton(onPressed: busy ? null : _save, child: const Text('Save payment'))),
      ]),
    ]);
  }
}

/// A new item, or changes to [item].
class PendingForm extends StatefulWidget {
  const PendingForm({super.key, required this.state, this.item, this.done, this.personId});
  final AppState state;
  final Pending? item;
  final VoidCallback? done;
  final String? personId;
  @override
  State<PendingForm> createState() => _PendingFormState();
}

class _PendingFormState extends State<PendingForm> {
  late final x = widget.item;
  late bool isMoney = x == null || x!.amount != null;
  late String side = x?.side ?? 'theirs', area = x?.area ?? 'personal', day = x?.day ?? localDay(widget.state.clock()), personId = x?.personId ?? widget.personId ?? '', method = x?.method ?? '', decisionId = x?.decisionId ?? '';
  late String? due = x?.due;
  late final title = TextEditingController(text: x?.title ?? '');
  late final amount = TextEditingController(text: x?.amount == null ? '' : formatRupees(x!.amount!).replaceFirst('₹', ''));
  late final why = TextEditingController(text: x?.why ?? '');
  late final notes = TextEditingController(text: x?.notes ?? '');
  String error = '';

  @override
  void dispose() {
    for (final c in [title, amount, why, notes]) {
      c.dispose();
    }
    super.dispose();
  }

  void _close() => widget.done != null ? widget.done!() : Navigator.of(context).pop();

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final s = widget.state, now = s.clock();
    final v = isMoney ? parseRupees(amount.text) : null;
    if (isMoney && (v == null || v == 0)) return setState(() => error = 'Write the amount in rupees.');
    try {
      await s.save(x == null
          ? Pending.fresh(now: now, id: s.newId(), area: area, side: side, title: title.text, day: day, amount: v, personId: personId, due: due, why: why.text, method: method, decisionId: decisionId, notes: notes.text)
          : x!.edited(now, area: area, side: side, title: title.text, day: day, amount: v, personId: personId, due: due, why: why.text, method: method, decisionId: decisionId, notes: notes.text));
      doneFeel();
      if (mounted) _close();
    } catch (e) {
      if (mounted) setState(() => error = whyNot(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final today = localDay(s.clock());
    final decision = s.decisions.where((d) => d.id == decisionId).firstOrNull;
    return SheetBody(x == null ? 'Add to pending' : 'Edit', [
      if (x == null || x!.paid == 0) ...[
        sheetLabel(context, 'What is it?'),
        chipRow([(true, 'Money'), (false, 'A promise')], isMoney, (v) => setState(() => isMoney = v)),
      ],
      sheetLabel(context, 'Whose turn?'),
      chipRow([('theirs', isMoney ? 'Owed to me' : 'Promised to me'), ('mine', isMoney ? 'I owe' : 'I promised')], side, (v) => setState(() => side = v)),
      const SizedBox(height: 12),
      Field(title, 'In short'),
      if (isMoney) ...[const SizedBox(height: 10), Field(amount, 'Amount (₹)', number: true)],
      if (showPeople) sheetLabel(context, 'Person'),
      if (showPeople) chipRow([('', 'Nobody'), for (final y in s.people) (y.id, y.name)], personId, (v) => setState(() => personId = v)),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        QuickButton('${isMoney ? 'Given' : 'Promised'}: ${dayWords(day, today)}', onPressed: () async {
          final d = await showDatePicker(context: context, initialDate: DateTime.parse(day), firstDate: DateTime(2015), lastDate: s.clock());
          if (d != null && mounted) setState(() => day = localDay(d));
        }),
        QuickButton(due == null ? 'Due: no date' : 'Due: ${dayWords(due!, today)}', onPressed: () async {
          final v = await pickDue(context, due, today);
          if (v != null && mounted) setState(() => due = v.isEmpty ? null : v);
        }),
        QuickButton('Decision: ${decision?.title ?? 'none'}', onPressed: () async {
          final v = await pickOne<String>(context, title: 'Linked decision', current: decisionId, options: [('', 'None', null), for (final d in s.decisions) (d.id, d.title, null)]);
          if (v != null && mounted) setState(() => decisionId = v);
        }),
      ]),
      if (isMoney) ...[
        sheetLabel(context, 'Paid by'),
        chipRow([('', 'Not written'), for (final m in methods) (m, methodLabel[m]!)], method, (v) => setState(() => method = v)),
      ],
      sheetLabel(context, 'Area'),
      chipRow([for (final a in areas) (a, areaLabel[a]!)], area, (v) => setState(() => area = v)),
      const SizedBox(height: 14),
      Field(why, 'Reason', lines: 2),
      const SizedBox(height: 10),
      Field(notes, 'Notes (optional)', lines: 2),
      ErrorText(error),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: _close, child: const Text('Cancel'))),
        const SizedBox(width: 10),
        Expanded(child: FilledButton(onPressed: _save, child: const Text('Save'))),
      ]),
    ]);
  }
}
