// Finance, called Money until 2026-12-17 (approved sample, 2026-12-15): money left this month, spending by category against the
// limits, how much was needed, money given to and got from people, and every spend this month.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../parts.dart';
import '../periods.dart';
import 'add.dart';
import 'chart.dart';
import 'common.dart';
import 'flow.dart';
import 'numbers.dart';
import 'on_top.dart';
import 'search.dart';
import 'theme.dart';

String upFirst(String s) => s[0].toUpperCase() + s.substring(1);

/// [month] YYYY-MM; '' counts everything it is given.
Map<String, int> byCategory(Iterable<Entry> latest, String month) {
  final out = <String, int>{};
  for (final e in latest) {
    if (e.kind == 'spend' && (month.isEmpty || e.day.startsWith('$month-'))) out[e.category ?? 'other'] = (out[e.category ?? 'other'] ?? 0) + (e.amount ?? 0);
  }
  return out;
}

class MoneyPage extends StatefulWidget {
  const MoneyPage({super.key, required this.state});
  final AppState state;
  @override
  State<MoneyPage> createState() => _MoneyPageState();
}

class _MoneyPageState extends State<MoneyPage> {
  /// The day, week, month or year he is looking at; this month until he picks one (D35).
  Period? picked;

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final now = s.clock();
    final month = monthOf(now);
    final today = localDay(now);
    final period = picked ?? periodOf('month', today);
    final words = nowWords(period, today);
    // The limits are for a month, as they stand now.
    final limited = period.span == 'month' && words != null;
    final inside = s.latest.where((e) => within(period, e.day)).toList();
    final latest = s.latest;
    final money = moneyLeft(latest, month);
    final cats = byCategory(inside, '');
    final limits = limited ? currentLimits(s.limits) : const <String, int>{};
    final need = necessity(inside, '');
    final bars = spendBars(latest, period, today);
    final spends = inside.where((e) => e.kind == 'spend' || e.kind == 'received').toList()
      ..sort((a, b) => b.day.compareTo(a.day) == 0 ? b.created.compareTo(a.created) : b.day.compareTo(a.day));
    final people = {for (final x in s.people) x.id: x};
    final shown = {...cats.keys, ...limits.keys}.toList()..sort((a, b) => (cats[b] ?? 0).compareTo(cats[a] ?? 0));
    final total = need.needed + need.notNeeded + need.unanswered;

    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
      children: [
        PageTitle('Finance', kicker: monthWords(month)),
        SearchField(state: s, tab: 'money'),
        OnTopPanel(state: s, tab: 'money'),
        FlowPanel(state: s, at: period, onAt: (v) => setState(() => picked = v)),
        NumbersPanel(state: s, tab: 'money'),
        Panel(color: p.dark ? p.blueSoft : p.blue, children: [
          Text('Money left this month', style: TextStyle(color: p.dark ? p.blueInk : Colors.white70, fontSize: 15)),
          Text(money.left == null ? rupees(money.spent) : rupees(money.left!), style: TextStyle(color: p.dark ? p.text : Colors.white, fontSize: 34, fontWeight: FontWeight.w800)),
          Text(money.budget == null ? 'spent so far · no budget set' : 'of ${rupees(money.budget!)} · spent ${rupees(money.spent)}', style: TextStyle(color: p.dark ? p.blueInk : Colors.white70, fontSize: 14)),
          if (money.budget != null) ...[const SizedBox(height: 10), Bar(money.budget == 0 ? 1 : money.spent / money.budget!, bad: (money.left ?? 0) < 0)],
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _OnBlue('＋ Spend', () => openAdd(context, s, kind: 'spend')),
            _OnBlue('＋ Income', () => openAdd(context, s, kind: 'received')),
            _OnBlue(money.budget == null ? 'Set budget' : 'Change budget', () => _amountSheet(context, s, title: 'Monthly budget', current: money.budget, save: (v) => s.save(newBudget(v, s.clock(), s.newId())))),
          ]),
        ]),
        if (period.span != 'day' && spends.any((e) => e.kind == 'spend'))
          Panel(children: [
            PanelHead(period.span == 'year' ? 'Spending by month' : 'Spending by day', sub: 'Tap a ${period.span == 'year' ? 'month' : 'day'} to see what it was'),
            Bars(bars: bars, active: bars.length - 1, drag: false, onPick: (i) => openSpendChart(context, s, period: period, start: bars[i].key)),
          ]),
        Panel(children: [
          PanelHead('By category', sub: limited ? 'Tap one to see every spend, or to set its limit' : '${words == null ? period.label : upFirst(words)} · tap one to see every spend'),
          if (shown.isEmpty) Text(words == null ? 'No spends in this time.' : 'No spends yet $words.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final c in shown)
            InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => openSpendChart(context, s, category: c, period: period, actions: [
                if (limited) QuickButton(limits[c] == null ? 'Set a limit' : 'Change the limit: ${rupees(limits[c]!)}', onPressed: () => _amountSheet(context, s, title: '${categoryLabel[c]} limit a month', current: limits[c], save: (v) => s.save(Limit.fresh(c, v, s.clock(), s.newId())))),
              ]),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 13),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Text('${categoryIcon[c]}  ', style: const TextStyle(fontSize: 16)),
                    Expanded(child: Text(categoryLabel[c]!, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.text))),
                    Text(rupees(cats[c] ?? 0), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: (limits[c] != null && (cats[c] ?? 0) > limits[c]!) ? p.red : p.text)),
                    if (limits[c] != null) Text(' / ${rupees(limits[c]!)}', style: TextStyle(fontSize: 14, color: p.muted)),
                  ]),
                  if (limits[c] != null) ...[const SizedBox(height: 6), Bar((cats[c] ?? 0) / limits[c]!, bad: (cats[c] ?? 0) > limits[c]!)],
                ]),
              ),
            ),
          const SizedBox(height: 4),
          Align(
            alignment: Alignment.centerLeft,
            child: QuickButton('Set a limit', onPressed: () async {
              final c = await pickOne<String>(context, title: 'Limit for which category?', options: [for (final c in categories) (c, categoryLabel[c]!, Text(categoryIcon[c]!))]);
              if (c != null && context.mounted) {
                _amountSheet(context, s, title: '${categoryLabel[c]} limit a month', current: limits[c], save: (v) => s.save(Limit.fresh(c, v, s.clock(), s.newId())));
              }
            }),
          ),
        ]),
        Panel(children: [
          PanelHead('Was it needed?', sub: total == 0 ? 'Nothing spent yet' : '${(need.needed * 100 / total).round()}% ${words == null ? 'of ${period.label}' : words == 'today' ? 'of today' : 'of $words'} was needed'),
          Line(lead: Disc('✓', bg: p.greenSoft, fg: p.green), title: rupees(need.needed), sub: 'Needed'),
          Line(lead: Disc('✕', bg: p.redSoft, fg: p.red), title: rupees(need.notNeeded), sub: 'Not needed'),
          Line(lead: const Disc('?'), title: rupees(need.unanswered), sub: 'Not answered yet · the evening review asks', divider: false),
        ]),
        Panel(children: [
          PanelHead(words == null ? period.label : upFirst(words), sub: '${spends.length} ${spends.length == 1 ? 'entry' : 'entries'}', trailing: QuickButton(period.span == 'year' ? 'By month' : 'By day', onPressed: () => openSpendChart(context, s, period: period))),
          if (spends.isEmpty) Text('Nothing yet.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final e in spends.take(40))
            Line(
              lead: e.kind == 'received' ? Disc('＋', bg: p.greenSoft, fg: p.green) : Disc(categoryIcon[e.category ?? 'other']!, bg: p.soft, fg: p.text),
              title: '${e.kind == 'received' ? '+' : ''}${rupees(e.amount ?? 0)}${e.text.isEmpty ? '' : ' · ${e.text}'}',
              sub: [
                dayWords(e.day, today),
                if (e.kind == 'spend') categoryLabel[e.category ?? 'other']!,
                if (e.kind == 'received') 'Got',
                if (e.personId != null && people[e.personId] != null) people[e.personId]!.name,
                if (e.necessary == false) 'not needed',
                ?e.notes,
                if (e.overReason != null) 'over a limit: ${e.overReason}',
              ].join(' · '),
              onTap: () => openSheet(context, MoneySheet(state: s, id: e.id)),
              divider: e != spends.take(40).last,
            ),
          if (spends.length > 40) Text('${spends.length - 40} more. Pick a shorter time above to see them.', style: TextStyle(color: p.muted, fontSize: 15)),
        ]),
      ],
    );
  }
}

/// One spend, or money got: everything about it, and an edit form (an edit is a new version).
class MoneySheet extends StatefulWidget {
  const MoneySheet({super.key, required this.state, required this.id});
  final AppState state;
  final String id;
  @override
  State<MoneySheet> createState() => _MoneySheetState();
}

class _MoneySheetState extends State<MoneySheet> {
  bool editing = false;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.state,
        builder: (context, _) {
          final s = widget.state;
          final e = s.latest.where((x) => x.id == widget.id).firstOrNull;
          if (e == null) return const SizedBox.shrink(); // locked while the sheet was open
          final got = e.kind == 'received';
          if (editing) return _MoneyForm(state: s, entry: e, done: () => setState(() => editing = false));
          final person = s.people.where((x) => x.id == e.personId).firstOrNull;
          final rows = [
            ('Amount', '${got ? '+' : ''}${rupees(e.amount ?? 0)}'),
            ('Day', dayWords(e.day, localDay(s.clock()))),
            if (!got) ('Category', categoryLabel[e.category ?? 'other']!),
            ('Area', areaLabel[e.area]!),
            ('Paid by', methodLabel[e.method] ?? 'Not written'),
            ('Person', person?.name ?? 'Nobody'),
            ('Reason', e.why ?? 'Not written'),
            ('Comment', e.notes ?? 'Not written'),
            if (!got) ('Needed?', e.necessary == null ? 'Not answered' : (e.necessary! ? 'Yes' : 'No')),
            if (e.overReason != null) ('Over a limit because', e.overReason!),
          ];
          final p = Pal.of(context);
          return SheetBody(e.text.isEmpty ? (got ? 'Money got' : 'Spend') : e.text, [
            for (final (k, v) in rows)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(width: 116, child: Text(k, style: TextStyle(fontSize: 15, color: p.muted))),
                  Expanded(child: Text(v, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: p.text))),
                ]),
              ),
            if (!got) Text('Bills and screenshots open on the website.', style: TextStyle(fontSize: 14, color: p.muted)),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: OutlinedButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Back'))),
              const SizedBox(width: 10),
              Expanded(child: FilledButton(onPressed: () => setState(() => editing = true), child: const Text('Edit'))),
            ]),
          ]);
        },
      );
}

class _MoneyForm extends StatefulWidget {
  const _MoneyForm({required this.state, required this.entry, required this.done});
  final AppState state;
  final Entry entry;
  final VoidCallback done;
  @override
  State<_MoneyForm> createState() => _MoneyFormState();
}

class _MoneyFormState extends State<_MoneyForm> {
  late final Entry e = widget.entry;
  late final text = TextEditingController(text: e.text);
  late final amount = TextEditingController(text: formatRupees(e.amount ?? 0).replaceFirst('₹', ''));
  late final why = TextEditingController(text: e.why ?? '');
  late final notes = TextEditingController(text: e.notes ?? '');
  late String day = e.day, area = e.area, method = e.method ?? '', personId = e.personId ?? '', category = e.category ?? 'other';
  late bool? necessary = e.necessary;
  String error = '';

  @override
  void dispose() {
    text.dispose();
    amount.dispose();
    why.dispose();
    notes.dispose();
    super.dispose();
  }

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final v = parseRupees(amount.text);
    if (v == null || v == 0) return setState(() => error = 'Write the amount, like 250 or 1,200.50.');
    try {
      await widget.state.save(e.editMoney(widget.state.clock(),
          text: text.text, amount: v, day: day, area: area, category: category, necessary: necessary, method: method, personId: personId, why: why.text, notes: notes.text));
      doneFeel();
      if (mounted) widget.done();
    } catch (x) {
      if (mounted) setState(() => error = whyNot(x));
    }
  }

  @override
  Widget build(BuildContext context) {
    final got = e.kind == 'received';
    final s = widget.state;
    final today = localDay(s.clock());
    return SheetBody('Edit', [
      Field(text, 'What'),
      const SizedBox(height: 10),
      Field(amount, 'Amount (₹)', number: true),
      const SizedBox(height: 10),
      Align(
        alignment: Alignment.centerLeft,
        child: QuickButton('Day: ${dayWords(day, today)}', onPressed: () async {
          final d = await showDatePicker(context: context, initialDate: DateTime.parse(day), firstDate: DateTime(2020), lastDate: s.clock());
          if (d != null && mounted) setState(() => day = localDay(d));
        }),
      ),
      if (!got) ...[sheetLabel(context, 'Category'), chipRow([for (final c in categories) (c, categoryLabel[c]!)], category, (v) => setState(() => category = v))],
      sheetLabel(context, 'Area'),
      chipRow([for (final a in areas) (a, areaLabel[a]!)], area, (v) => setState(() => area = v)),
      sheetLabel(context, 'Paid by'),
      chipRow([('', 'Not written'), for (final m in methods) (m, methodLabel[m]!)], method, (v) => setState(() => method = v)),
      if (showPeople) sheetLabel(context, 'Person'),
      if (showPeople) chipRow([('', 'Nobody'), for (final x in s.people) (x.id, x.name)], personId, (v) => setState(() => personId = v)),
      if (!got) ...[sheetLabel(context, 'Needed?'), chipRow([(true, 'Yes'), (false, 'No')], necessary, (v) => setState(() => necessary = v))],
      const SizedBox(height: 14),
      Field(why, 'Reason: why was it paid?', lines: 2),
      const SizedBox(height: 10),
      Field(notes, 'Comment', lines: 2),
      ErrorText(error),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: widget.done, child: const Text('Cancel'))),
        const SizedBox(width: 10),
        Expanded(child: FilledButton(onPressed: _save, child: const Text('Save'))),
      ]),
    ]);
  }
}

class _OnBlue extends StatelessWidget {
  const _OnBlue(this.label, this.onTap);
  final String label;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => TextButton(
        style: TextButton.styleFrom(
          backgroundColor: Colors.white24,
          foregroundColor: Colors.white,
          minimumSize: const Size(48, 48),
          shape: const StadiumBorder(),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        ),
        onPressed: onTap,
        child: Text(label),
      );
}

/// Asks for an amount in rupees and saves it.
Future<void> _amountSheet(BuildContext context, AppState s, {required String title, int? current, required Future<void> Function(int) save}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (ctx) => AmountSheet(title: title, current: current, save: save),
    );

class AmountSheet extends StatefulWidget {
  const AmountSheet({super.key, required this.title, this.current, required this.save, this.allowZero = false, this.note});
  final String title;
  final int? current;
  final bool allowZero;
  final String? note;
  final Future<void> Function(int) save;
  @override
  State<AmountSheet> createState() => _AmountSheetState();
}

class _AmountSheetState extends State<AmountSheet> {
  late final amount = TextEditingController(text: widget.current == null ? '' : formatRupees(widget.current!).replaceFirst('₹', ''));
  String error = '';

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final v = parseRupees(amount.text);
    if (v == null || (v == 0 && !widget.allowZero)) return setState(() => error = widget.allowZero ? 'Write the amount, like 2,000 (0 = nothing).' : 'Write the amount, like 20,000.');
    try {
      await widget.save(v);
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
        Text(widget.title, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: p.text)),
        if (widget.note != null) Text(widget.note!, style: TextStyle(fontSize: 14, color: p.muted)),
        const SizedBox(height: 12),
        Field(amount, 'Amount (₹)', number: true, autofocus: true, onSubmitted: (_) => _save()),
        ErrorText(error),
        const SizedBox(height: 12),
        FilledButton(onPressed: _save, child: const Text('Save')),
      ]),
    );
  }
}
