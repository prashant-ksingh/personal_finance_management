// A chart that answers "what happened" (owner 2026-12-17, D31): tap a bar, or step from bar to bar,
// and what stands behind it is listed below. The website has the same (web/src/what.ts).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../periods.dart';
import 'common.dart';
import 'money.dart';
import 'theme.dart';

typedef ChartBar = ({String key, String label, String text, int value});

/// One line behind a bar. [openId]: the entry it opens.
typedef BehindRow = ({String title, String sub, String value, String? openId});

/// A bar for each day of this month up to today, of one category or of all spends.
List<ChartBar> spendByDay(Iterable<Entry> latest, DateTime now, {String? category}) => [
      for (var d = 1; d <= now.day; d++)
        () {
          final day = '${monthOf(now)}-${two(d)}';
          final sum = latest.where((e) => e.kind == 'spend' && e.day == day && (category == null || (e.category ?? 'other') == category)).fold<int>(0, (s, e) => s + (e.amount ?? 0));
          return (key: day, label: '$d', text: '$d ${monthsShort[now.month - 1]}: ${formatRupees(sum)}', value: sum);
        }(),
    ];

/// The spends in a day (YYYY-MM-DD) or a month (YYYY-MM), or in [period], the largest first.
List<BehindRow> spendsBehind(Iterable<Entry> latest, String when, {String? category, Period? period}) {
  final rows = latest.where((e) => e.kind == 'spend' && (period == null ? e.day.startsWith(when) : within(period, e.day)) && (category == null || (e.category ?? 'other') == category)).toList()
    ..sort((a, b) => (b.amount ?? 0) != (a.amount ?? 0) ? (b.amount ?? 0).compareTo(a.amount ?? 0) : a.id.compareTo(b.id));
  return [
    for (final e in rows)
      (
        title: e.text.isEmpty ? 'Spend' : e.text,
        sub: ['${int.parse(e.day.substring(8))} ${monthsShort[int.parse(e.day.substring(5, 7)) - 1]}', categoryLabel[e.category ?? 'other']!, if (e.necessary == false) 'not needed', ?e.why].join(' · '),
        value: formatRupees(e.amount ?? 0),
        openId: e.id,
      ),
  ];
}

/// The bars alone. A thin bar is hard to hit, so the nearest one to the finger is chosen.
class Bars extends StatelessWidget {
  const Bars({super.key, required this.bars, required this.active, required this.onPick, this.height = 130, this.drag = true});
  final List<ChartBar> bars;
  final int active;
  final void Function(int) onPick;
  final double height;

  /// Sliding a finger along the bars picks too; off where a pick opens something.
  final bool drag;

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final most = bars.fold<int>(1, (m, b) => b.value > m ? b.value : m);
    final many = bars.length > 12;
    return LayoutBuilder(builder: (context, c) {
      void pick(double x) => onPick((x / c.maxWidth * bars.length).floor().clamp(0, bars.length - 1));
      return Semantics(
        label: bars.map((b) => b.text).join(', '),
        child: ExcludeSemantics(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTapUp: (d) => pick(d.localPosition.dx),
            onHorizontalDragUpdate: drag ? (d) => pick(d.localPosition.dx) : null,
            child: Column(children: [
              SizedBox(
                height: height,
                child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  for (final (i, b) in bars.indexed)
                    Expanded(
                      child: Container(
                        height: (height - 2) * b.value / most + 2,
                        margin: EdgeInsets.symmetric(horizontal: many ? 1 : 6),
                        decoration: BoxDecoration(color: i == active ? p.blue : p.blue.withValues(alpha: 0.4), borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                      ),
                    ),
                ]),
              ),
              const SizedBox(height: 4),
              Row(children: [
                for (final (i, b) in bars.indexed)
                  if (!many)
                    Expanded(child: Text(b.label, textAlign: TextAlign.center, maxLines: 1, style: TextStyle(fontSize: 14, color: i == active ? p.text : p.muted, fontWeight: i == active ? FontWeight.w800 : null))),
                if (many) ...[Text(bars.first.label, style: TextStyle(fontSize: 14, color: p.muted)), const Spacer(), Text(bars.last.label, style: TextStyle(fontSize: 14, color: p.muted))],
              ]),
            ]),
          ),
        ),
      );
    });
  }
}

class ChartSheet extends StatefulWidget {
  const ChartSheet({super.key, required this.state, required this.title, required this.bars, required this.behind, this.all, this.start, this.actions = const []});
  final AppState state;
  final String title;
  final List<ChartBar> Function() bars;
  final List<BehindRow> Function(String key) behind;

  /// Every line of the whole chart, under those of the chosen bar.
  final List<BehindRow> Function()? all;

  /// The bar chosen at first; the last one otherwise.
  final String? start;
  final List<Widget> actions;
  @override
  State<ChartSheet> createState() => _ChartSheetState();
}

class _ChartSheetState extends State<ChartSheet> {
  late int active = () {
    final bars = widget.bars();
    final i = bars.indexWhere((b) => b.key == widget.start);
    return i < 0 ? bars.length - 1 : i;
  }();

  List<Widget> _lines(List<BehindRow> rows) {
    final p = Pal.of(context);
    return [
      for (final r in rows)
        Line(
          title: r.title,
          sub: r.sub,
          trailing: Text(r.value, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: p.text)),
          onTap: r.openId == null ? null : () => openSheet(context, MoneySheet(state: widget.state, id: r.openId!)),
          divider: r != rows.last,
        ),
    ];
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.state,
        builder: (context, _) {
          final p = Pal.of(context);
          final bars = widget.bars();
          if (bars.isEmpty) return const SizedBox.shrink();
          final at = active.clamp(0, bars.length - 1);
          final rows = widget.behind(bars[at].key);
          final all = widget.all?.call();
          void go(int i) {
            tapFeel();
            setState(() => active = i);
          }

          return SheetBody(widget.title, [
            Semantics(liveRegion: true, child: Text(bars[at].text, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: p.text))),
            const SizedBox(height: 10),
            Bars(bars: bars, active: at, onPick: (i) => setState(() => active = i)),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: OutlinedButton(onPressed: at > 0 ? () => go(at - 1) : null, child: const Text('‹ Previous'))),
              const SizedBox(width: 10),
              Expanded(child: OutlinedButton(onPressed: at < bars.length - 1 ? () => go(at + 1) : null, child: const Text('Next ›'))),
            ]),
            sheetLabel(context, 'What happened'),
            if (rows.isEmpty) Text('Nothing written down.', style: TextStyle(fontSize: 15, color: p.muted)),
            ..._lines(rows),
            if (all != null && all.length > rows.length) ...[sheetLabel(context, 'Every one this month (${all.length})'), ..._lines(all)],
            if (widget.actions.isNotEmpty) ...[const SizedBox(height: 12), ...widget.actions],
          ]);
        },
      );
}

/// This month's spends by day, of one category or of all.
void openSpendChart(BuildContext context, AppState s, {String? category, String? start, Period? period, List<Widget> actions = const []}) {
  final today = localDay(s.clock());
  final p = period ?? periodOf('month', today);
  final words = nowWords(p, today);
  openSheet(
    context,
    ChartSheet(
      state: s,
      title: '${category == null ? 'Spending' : categoryLabel[category]!}${words == null ? ' · ${p.label}' : ', $words'}',
      bars: () => spendBars(s.latest, p, today, category: category),
      behind: (day) => spendsBehind(s.latest, day, category: category),
      all: () => spendsBehind(s.latest, '', category: category, period: p),
      start: start ?? spendBars(s.latest, p, today, category: category).where((b) => b.value > 0).lastOrNull?.key,
      actions: actions,
    ),
  );
}
