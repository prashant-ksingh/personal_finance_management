// Money (approved sample, 2026-12-15): money left this month, spending by category against the
// limits, how much was needed, money given to and got from people, and every spend this month.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import 'add.dart';
import 'common.dart';
import 'search.dart';
import 'theme.dart';

Map<String, int> byCategory(Iterable<Entry> latest, String month) {
  final out = <String, int>{};
  for (final e in latest) {
    if (e.kind == 'spend' && e.day.startsWith('$month-')) out[e.category ?? 'other'] = (out[e.category ?? 'other'] ?? 0) + (e.amount ?? 0);
  }
  return out;
}

({int needed, int notNeeded, int unanswered}) necessity(Iterable<Entry> latest, String month) {
  var a = 0, b = 0, c = 0;
  for (final e in latest) {
    if (e.kind != 'spend' || !e.day.startsWith('$month-')) continue;
    final n = e.amount ?? 0;
    if (e.necessary == true) {
      a += n;
    } else if (e.necessary == false) {
      b += n;
    } else {
      c += n;
    }
  }
  return (needed: a, notNeeded: b, unanswered: c);
}

class MoneyPage extends StatelessWidget {
  const MoneyPage({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final s = state;
    final p = Pal.of(context);
    final now = s.clock();
    final month = monthOf(now);
    final today = localDay(now);
    final latest = s.latest;
    final money = moneyLeft(latest, month);
    final cats = byCategory(latest, month);
    final limits = currentLimits(s.limits);
    final need = necessity(latest, month);
    final spends = latest.where((e) => (e.kind == 'spend' || e.kind == 'received') && e.day.startsWith('$month-')).toList()
      ..sort((a, b) => b.day.compareTo(a.day) == 0 ? b.created.compareTo(a.created) : b.day.compareTo(a.day));
    final people = {for (final x in s.people) x.id: x};
    final shown = {...cats.keys, ...limits.keys}.toList()..sort((a, b) => (cats[b] ?? 0).compareTo(cats[a] ?? 0));
    final total = need.needed + need.notNeeded + need.unanswered;

    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
      children: [
        PageTitle('Money', kicker: monthWords(month)),
        SearchField(state: s, tab: 'money'),
        Panel(color: p.dark ? p.blueSoft : p.blue, children: [
          Text('Money left this month', style: TextStyle(color: p.dark ? p.blueInk : Colors.white70, fontSize: 15)),
          Text(money.left == null ? rupees(money.spent) : rupees(money.left!), style: TextStyle(color: p.dark ? p.text : Colors.white, fontSize: 34, fontWeight: FontWeight.w800)),
          Text(money.budget == null ? 'spent so far · no budget set' : 'of ${rupees(money.budget!)} · spent ${rupees(money.spent)}', style: TextStyle(color: p.dark ? p.blueInk : Colors.white70, fontSize: 14)),
          if (money.budget != null) ...[const SizedBox(height: 10), Bar(money.budget == 0 ? 1 : money.spent / money.budget!, bad: (money.left ?? 0) < 0)],
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _OnBlue('＋ Spend', () => openAdd(context, s, kind: 'spend')),
            _OnBlue(money.budget == null ? 'Set budget' : 'Change budget', () => _amountSheet(context, s, title: 'Monthly budget', current: money.budget, save: (v) => s.save(newBudget(v, s.clock(), s.newId())))),
          ]),
        ]),
        Panel(children: [
          PanelHead('By category', sub: limits.isEmpty ? 'Tap a category to set a limit' : 'Limits in grey; tap to change'),
          if (shown.isEmpty) Text('No spends yet this month.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final c in shown)
            InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => _amountSheet(context, s, title: '${categoryLabel[c]} limit a month', current: limits[c], save: (v) => s.save(Limit.fresh(c, v, s.clock(), s.newId()))),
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
          PanelHead('Was it needed?', sub: total == 0 ? 'Nothing spent yet' : '${(need.needed * 100 / total).round()}% of this month was needed'),
          Line(lead: Disc('✓', bg: p.greenSoft, fg: p.green), title: rupees(need.needed), sub: 'Needed'),
          Line(lead: Disc('✕', bg: p.redSoft, fg: p.red), title: rupees(need.notNeeded), sub: 'Not needed'),
          Line(lead: const Disc('?'), title: rupees(need.unanswered), sub: 'Not answered yet · the evening review asks', divider: false),
        ]),
        Panel(children: [
          PanelHead('This month', sub: '${spends.length} entries'),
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
                if (e.overReason != null) 'over a limit: ${e.overReason}',
              ].join(' · '),
              divider: e != spends.take(40).last,
            ),
        ]),
      ],
    );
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

  Future<void> _save() async {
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
