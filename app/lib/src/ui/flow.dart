// Income against expense, for any day, week, month or year (owner 2026-12-17, D35).

import 'package:material_ui/material_ui.dart' hide Flow;

import '../app_state.dart';
import '../board.dart';
import '../periods.dart';
import 'common.dart';
import 'theme.dart';

/// Blue for income, orange for expense: told apart by colour-blind eyes on every look.
(Color, Color) flowColours(Pal p) => p.dark ? (const Color(0xFF4A8FE0), const Color(0xFFD96A33)) : (const Color(0xFF2A78D6), const Color(0xFFCF5A1F));

class FlowPanel extends StatefulWidget {
  const FlowPanel({super.key, required this.state, this.at, this.onAt, this.onMore});
  final AppState state;

  /// The chosen period, when the page around it follows; its own otherwise.
  final Period? at;
  final void Function(Period)? onAt;

  /// Today's card: a way to Finance in place of the list of every period.
  final VoidCallback? onMore;
  @override
  State<FlowPanel> createState() => _FlowPanelState();
}

class _FlowPanelState extends State<FlowPanel> {
  Period? own;

  @override
  Widget build(BuildContext context) {
    final s = widget.state, pal = Pal.of(context), latest = s.latest;
    final today = localDay(s.clock());
    final p = widget.at ?? own ?? periodOf('month', today);
    void go(Period next) {
      tapFeel();
      widget.onAt == null ? setState(() => own = next) : widget.onAt!(next);
    }

    final flow = flowIn(latest, p);
    final columns = [for (final c in recentPeriods(p, today)) (c, flowIn(latest, c))];
    final most = columns.fold<int>(1, (m, c) => [m, c.$2.income, c.$2.spent].reduce((a, b) => a > b ? a : b));
    final (blue, orange) = flowColours(pal);
    Widget sum(String name, Color colour, int value) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(width: 12, height: 12, decoration: BoxDecoration(color: colour, borderRadius: BorderRadius.circular(3))),
              const SizedBox(width: 8),
              Text(name, style: TextStyle(fontSize: 15, color: pal.muted)),
            ]),
            Text(rupees(value), style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: pal.text)),
          ]),
        );
    Widget column(Color colour, int value) => Container(
          width: 14,
          height: 88 * value / most + 2,
          decoration: BoxDecoration(color: colour, borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
        );

    return Panel(children: [
      PanelHead('Income and expense', trailing: widget.onMore == null ? null : QuickButton('Finance', onPressed: widget.onMore!)),
      chipRow([for (final e in spanLabel.entries) (e.key, e.value)], p.span, (v) => go(respan(p, v, today))),
      Row(children: [
        IconButton(tooltip: 'The ${p.span} before', constraints: const BoxConstraints(minWidth: 48, minHeight: 48), onPressed: () => go(stepPeriod(p, -1)), icon: const Icon(Icons.chevron_left)),
        Expanded(
          child: TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            onPressed: () async {
              final day = await showDatePicker(context: context, firstDate: DateTime(2000), lastDate: s.clock(), initialDate: DateTime.parse(within(p, today) ? today : p.from), helpText: 'Go to a date');
              if (day != null && mounted) go(periodOf(p.span, localDay(day)));
            },
            child: Text(p.label, textAlign: TextAlign.center, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.text)),
          ),
        ),
        IconButton(
            tooltip: 'The ${p.span} after',
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            onPressed: p.to.compareTo(today) >= 0 ? null : () => go(stepPeriod(p, 1)),
            icon: const Icon(Icons.chevron_right)),
      ]),
      const SizedBox(height: 4),
      Row(children: [sum('Income', blue, flow.income), sum('Expense', orange, flow.spent)]),
      const SizedBox(height: 6),
      Text(flow.income == 0 && flow.spent == 0 ? 'No money written down here.' : leftWords(flow), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: pal.text)),
      if (flow.income == 0 && flow.spent > 0) Text('Write income down with “Got money”.', style: TextStyle(fontSize: 15, color: pal.muted)),
      const SizedBox(height: 10),
      Row(children: [
        for (final (c, f) in columns)
          Expanded(
            child: Semantics(
              button: true,
              selected: c.from == p.from,
              label: '${c.label}: income ${rupees(f.income)}, expense ${rupees(f.spent)}',
              excludeSemantics: true,
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () => go(c),
                child: Container(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  decoration: BoxDecoration(color: c.from == p.from ? pal.soft : null, borderRadius: BorderRadius.circular(8)),
                  child: Column(children: [
                    Container(
                      height: 91,
                      decoration: BoxDecoration(border: Border(bottom: BorderSide(color: pal.line))),
                      child: Row(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [column(blue, f.income), const SizedBox(width: 2), column(orange, f.spent)]),
                    ),
                    const SizedBox(height: 4),
                    FittedBox(child: Text(tick(c), style: TextStyle(fontSize: 14, color: c.from == p.from ? pal.text : pal.muted, fontWeight: c.from == p.from ? FontWeight.w800 : FontWeight.w500))),
                  ]),
                ),
              ),
            ),
          ),
      ]),
      if (widget.onMore == null) ...[
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: QuickButton('Every ${p.span}', onPressed: () => openSheet(context, _EveryPeriod(rows: everyPeriod(latest, p.span), span: p.span, onPick: go))),
        ),
      ],
    ]);
  }
}

class _EveryPeriod extends StatelessWidget {
  const _EveryPeriod({required this.rows, required this.span, required this.onPick});
  final List<(Period, Flow)> rows;
  final String span;
  final void Function(Period) onPick;
  @override
  Widget build(BuildContext context) => SheetBody('Every $span', [
        if (rows.isEmpty) const Text('No money written down yet.'),
        for (final (p, f) in rows.take(60))
          Line(
            title: p.label,
            sub: 'Income ${rupees(f.income)} · expense ${rupees(f.spent)}\n${leftWords(f)}',
            trailing: const Icon(Icons.chevron_right),
            onTap: () {
              Navigator.of(context).pop();
              onPick(p);
            },
          ),
        if (rows.length > 60) const Text('These are the latest 60. Tap the date on the card for an older one.'),
      ]);
}
