// Stickies and the order of Today's cards (owner 2026-12-17, D4).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../stickies.dart';
import '../widgets.dart';
import 'common.dart';
import 'labels.dart';
import 'theme.dart';

class StickiesPanel extends StatelessWidget {
  const StickiesPanel({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), s = state;
    final up = [for (final x in s.stickies) if (s.todayArea == 'both' || x.area == 'both' || x.area == s.todayArea) x];
    return Panel(children: [
      PanelHead('Stickies', sub: up.isEmpty ? 'A short note that stays here' : null, trailing: QuickButton('＋ Sticky', onPressed: () => openSheet(context, StickySheet(state: s)))),
      for (final x in up)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Material(
            color: Color.alphaBlend(labelColour(x.colour).withValues(alpha: 0.24), p.surface),
            borderRadius: BorderRadius.circular(12),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => openSheet(context, StickySheet(state: s, sticky: x)),
              child: Padding(
                padding: const EdgeInsets.only(left: 14),
                child: Row(children: [
                  Expanded(child: Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(x.text, style: TextStyle(fontSize: 16, color: p.text)))),
                  IconButton(
                    tooltip: 'Take down: ${x.text}',
                    icon: Icon(Icons.close, color: p.text),
                    onPressed: () async {
                      final bar = ScaffoldMessenger.of(context);
                      final gone = x.changed(s.clock(), down: true);
                      await s.save(gone);
                      bar
                        ..hideCurrentSnackBar()
                        ..showSnackBar(SnackBar(content: const Text('Taken down'), action: SnackBarAction(label: 'Undo', onPressed: () => s.save(gone.changed(s.clock(), down: false)))));
                    },
                  ),
                ]),
              ),
            ),
          ),
        ),
    ]);
  }
}

class StickySheet extends StatefulWidget {
  const StickySheet({super.key, required this.state, this.sticky});
  final AppState state;
  final Sticky? sticky;
  @override
  State<StickySheet> createState() => _StickySheetState();
}

class _StickySheetState extends State<StickySheet> {
  late final text = TextEditingController(text: widget.sticky?.text ?? '');
  late String colour = widget.sticky?.colour ?? 'yellow';
  String error = '';

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final s = widget.state;
    try {
      await s.save(widget.sticky?.changed(s.clock(), text: text.text, colour: colour) ?? Sticky.fresh(text: text.text, colour: colour, area: s.todayArea, now: s.clock(), id: s.newId()));
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } on ArgumentError catch (e) {
      setState(() => error = '${e.message}');
    }
  }

  @override
  Widget build(BuildContext context) => SheetBody(widget.sticky == null ? 'New sticky' : 'Sticky', [
        Field(text, 'What to remember', lines: 3, autofocus: widget.sticky == null, maxLength: maxSticky),
        Wrap(spacing: 4, children: [
          for (final c in stickyColours)
            Semantics(
              selected: c == colour,
              child: IconButton(
                tooltip: '${c[0].toUpperCase()}${c.substring(1)}',
                icon: Icon(c == colour ? Icons.check_circle : Icons.circle, size: 32, color: labelColour(c)),
                onPressed: () => setState(() => colour = c),
              ),
            ),
        ]),
        ErrorText(error),
        const SizedBox(height: 12),
        FilledButton(onPressed: _save, child: Text(widget.sticky == null ? 'Pin it' : 'Save')),
      ]);
}

/// Which cards Today shows, and in what order.
class TodayCardsSheet extends StatelessWidget {
  const TodayCardsSheet({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: state,
        builder: (context, _) {
          final p = Pal.of(context), pref = state.widgets;
          final order = arrange(todayCards.keys, pref);
          return SheetBody('Cards on Today', [
            Text('For this phone only.', style: TextStyle(fontSize: 15, color: p.muted)),
            for (final (i, k) in order.indexed)
              Row(children: [
                Expanded(
                  child: CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: !pref.hidden.contains(k),
                    title: Text(todayCards[k]!),
                    onChanged: (on) => state.setWidgets((order: order, hidden: [for (final x in pref.hidden) if (x != k) x, if (on != true) k])),
                  ),
                ),
                IconButton(tooltip: 'Move ${todayCards[k]} up', icon: const Icon(Icons.arrow_upward), onPressed: i == 0 ? null : () => state.setWidgets((order: moveCard(order, k, -1), hidden: pref.hidden))),
                IconButton(tooltip: 'Move ${todayCards[k]} down', icon: const Icon(Icons.arrow_downward), onPressed: i == order.length - 1 ? null : () => state.setWidgets((order: moveCard(order, k, 1), hidden: pref.hidden))),
              ]),
            const SizedBox(height: 8),
            OutlinedButton(onPressed: () => state.setWidgets(noPref), child: const Text('As it was')),
          ]);
        },
      );
}
