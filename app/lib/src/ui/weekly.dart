// Reviews › Weekly sit-down: the week against its plan, and a summary to pass to an AI. The owner
// sees all of the summary, ticks what goes in, and copies or shares it; PRFC sends nothing.

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../weekly.dart';
import 'common.dart';
import 'home.dart';
import 'inbox.dart';
import 'on_top.dart';
import 'search.dart';
import 'tasks_board.dart';
import 'theme.dart';
import 'usage.dart';

class SitdownPage extends StatefulWidget {
  const SitdownPage({super.key, required this.state});
  final AppState state;
  @override
  State<SitdownPage> createState() => _SitdownPageState();
}

class _SitdownPageState extends State<SitdownPage> {
  String kind = 'week';

  void _go(String key) {
    final s = widget.state;
    if (key == 'money') {
      Navigator.of(context).popUntil((r) => r.isFirst);
      return HomeShell.show(AppTab.money);
    }
    openPage(context, s, switch (key) {
      'tasks' => (x) => TasksBoardPage(state: x),
      'inbox' => (x) => InboxPage(state: x),
      _ => (x) => ScreenTimePage(state: x),
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context);
    final w = sitdown(s.weekly, kind, s.clock());
    const signs = {'money': '₹', 'screen': '◷', 'tasks': '✓', 'inbox': '▤'};
    return SubPage(
      title: 'Weekly sit-down',
      kicker: 'Reviews',
      search: SearchField(state: s, tab: 'reviews'),
      children: [
        Panel(children: [
          PanelHead(spanLabel[kind]!, sub: '${spanWords(w.span)}${w.span.days < w.span.full ? ', ${w.span.days} of ${w.span.full} days so far' : ''}'),
          chipRow([for (final k in spanKinds) (k, spanLabel[k]!)], kind, (k) => setState(() => kind = k)),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => openSheet(context, SummarySheet(state: s, kind: kind)), child: const Text('Summary for an AI')),
        ]),
        Panel(children: [
          for (final x in w.stats) Line(lead: Disc(signs[x.key]!), title: x.value, sub: '${x.title} · ${x.sub}', divider: x != w.stats.last, trailing: Icon(Icons.chevron_right, color: p.muted), onTap: () => _go(x.key)),
        ]),
        OnTopPanel(state: s, tab: 'home', title: 'Do this week'),
        if (w.goals.isNotEmpty) _against(p, 'Goals to reach', 'The line is the goal', w.goals),
        if (w.caps.isNotEmpty) _against(p, 'Limits to stay under', 'The line is the limit', w.caps),
        for (final part in weeklyParts)
          Panel(children: [
            PanelHead(weeklyPartLabel[part]!),
            for (final l in w.lines[part]!) Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Text(l, style: TextStyle(fontSize: 15, color: p.text))),
          ]),
      ],
    );
  }

  /// Measures of different kinds on one scale: 100% is the plan. Far over is drawn full; the words
  /// give the number.
  Widget _against(Pal p, String title, String sub, List<Gauge> rows) {
    final most = rows.fold<int>(125, (m, r) => r.percent > m ? r.percent : m).clamp(125, 200);
    return Panel(children: [
      PanelHead(title, sub: sub),
      for (final r in rows)
        MergeSemantics(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 7),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Text(r.label, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: p.text))),
                const SizedBox(width: 8),
                Text(r.flag == null ? '${r.percent}%' : '${r.flag} · ${r.percent}%', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: r.flag == 'Over' ? p.red : p.text)),
              ]),
              const SizedBox(height: 4),
              Bar(r.percent / most, expected: 100 / most, bad: r.flag == 'Over'),
              const SizedBox(height: 4),
              Text(r.text.substring(r.label.length + 2), style: TextStyle(fontSize: 14, color: p.muted)),
            ]),
          ),
        ),
    ]);
  }
}

class SummarySheet extends StatefulWidget {
  const SummarySheet({super.key, required this.state, required this.kind});
  final AppState state;
  final String kind;
  @override
  State<SummarySheet> createState() => _SummarySheetState();
}

class _SummarySheetState extends State<SummarySheet> {
  final parts = {...weeklyParts};
  bool names = false;
  late final text = TextEditingController(text: _fresh());

  String _fresh() => summaryText(widget.state.weekly, kind: widget.kind, parts: parts, names: names, now: widget.state.clock());

  /// A new tick starts the text afresh, also after the owner's own changes to it.
  void _tick(VoidCallback change) => setState(() {
        change();
        text.text = _fresh();
      });

  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  Future<void> _copy() async {
    try {
      await Clipboard.setData(ClipboardData(text: text.text));
      if (mounted) toast(context, 'Copied. Paste it where you want it.');
    } catch (_) {
      if (mounted) toast(context, 'It could not be copied.');
    }
  }

  Future<void> _share() async {
    var ok = false;
    try {
      ok = await widget.state.door?.send(text.text) ?? false;
    } catch (_) {
      ok = false;
    }
    if (!ok && mounted) toast(context, 'Sharing did not open. Use Copy summary.');
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    Widget tick(String label, bool on, void Function(bool) set) => CheckboxListTile(
          value: on,
          onChanged: (v) => _tick(() => set(v ?? false)),
          title: Text(label, style: const TextStyle(fontSize: 15)),
          controlAffinity: ListTileControlAffinity.leading,
          contentPadding: EdgeInsets.zero,
          dense: true,
        );
    return SheetBody('Summary for an AI', [
      Text('This is all of it. PRFC sends nothing: you copy or share it yourself. The app you give it to can read and keep it.', style: TextStyle(fontSize: 15, color: p.muted)),
      const SizedBox(height: 10),
      sheetLabel(context, 'What goes in'),
      for (final k in weeklyParts) tick(weeklyPartLabel[k]!, parts.contains(k), (v) => v ? parts.add(k) : parts.remove(k)),
      Divider(color: p.line),
      tick('Include names of people', names, (v) => names = v),
      const SizedBox(height: 8),
      Field(text, 'The summary (you can change it)', lines: 10, plain: true),
      const SizedBox(height: 12),
      ValueListenableBuilder(
        valueListenable: text,
        builder: (context, v, _) {
          final ready = parts.isNotEmpty && v.text.trim().isNotEmpty;
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            FilledButton(onPressed: ready ? _share : null, child: const Text('Share summary')),
            const SizedBox(height: 8),
            OutlinedButton(onPressed: ready ? _copy : null, child: const Text('Copy summary')),
          ]);
        },
      ),
    ]);
  }
}
