// Labels on a task, and the list of all labels with their colours (owner 2026-12-17, D20).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../labels.dart';
import 'common.dart';
import 'theme.dart';

const _colour = {
  'grey': Color(0xFF7A7F87),
  'red': Color(0xFFD93025),
  'orange': Color(0xFFE8710A),
  'yellow': Color(0xFFD9A400),
  'green': Color(0xFF1E8E3E),
  'teal': Color(0xFF12858F),
  'blue': Color(0xFF1A73E8),
  'purple': Color(0xFF8430CE),
};
Color labelColour(String name) => _colour[name] ?? _colour['grey']!;

/// The words keep the text colour, so every colour reads in every look.
class LabelChip extends StatelessWidget {
  const LabelChip(this.name, this.book, {super.key});
  final String name;
  final LabelBook book;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), c = labelColour(book.colourOf(name));
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
      decoration: BoxDecoration(color: Color.alphaBlend(c.withValues(alpha: 0.2), p.surface), border: Border.all(color: c.withValues(alpha: 0.55)), borderRadius: BorderRadius.circular(999)),
      child: Text(name, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: p.text)),
    );
  }
}

Widget _dot(String colour) => Container(width: 18, height: 18, decoration: BoxDecoration(color: labelColour(colour), shape: BoxShape.circle));

/// The labels picked for a task, or null when closed.
Future<List<String>?> pickLabels(BuildContext context, AppState s, {required String title, required List<String> current}) =>
    showModalBottomSheet<List<String>>(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => _PickLabels(state: s, title: title, current: current));

class _PickLabels extends StatefulWidget {
  const _PickLabels({required this.state, required this.title, required this.current});
  final AppState state;
  final String title;
  final List<String> current;
  @override
  State<_PickLabels> createState() => _PickLabelsState();
}

class _PickLabelsState extends State<_PickLabels> {
  late final on = [...widget.current];
  final more = <String>[];
  final text = TextEditingController();

  void _add() {
    final name = text.text.trim();
    if (name.isEmpty) return;
    final there = [...widget.state.labels.names, ...on, ...more].where((x) => x.toLowerCase() == name.toLowerCase()).firstOrNull ?? name;
    setState(() {
      more.add(there);
      if (!on.contains(there)) on.add(there);
      text.clear();
    });
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.state,
        builder: (context, _) {
          final book = widget.state.labels;
          return SheetBody(widget.title, [
            for (final n in {...book.names, ...widget.current, ...more})
              CheckboxListTile(
                value: on.contains(n),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Align(alignment: Alignment.centerLeft, child: LabelChip(n, book)),
                onChanged: (v) => setState(() => v! ? on.add(n) : on.remove(n)),
              ),
            const SizedBox(height: 8),
            Field(text, 'A new label', maxLength: maxLabel),
            Wrap(spacing: 8, children: [
              QuickButton('Add', onPressed: _add),
              QuickButton('Manage labels', onPressed: () => openSheet(context, LabelsSheet(state: widget.state))),
            ]),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: () {
                _add(); // what is still in the box counts too
                Navigator.of(context).pop(on);
              },
              child: const Text('Save'),
            ),
          ]);
        },
      );
}

/// Every label: its name and colour. A new name is also put on the tasks that carry the old one.
class LabelsSheet extends StatefulWidget {
  const LabelsSheet({super.key, required this.state});
  final AppState state;
  @override
  State<LabelsSheet> createState() => _LabelsSheetState();
}

typedef _Row = ({String? was, TextEditingController name, String colour});

class _LabelsSheetState extends State<LabelsSheet> {
  late final List<_Row> rows = [for (final l in widget.state.labels.list) (was: l.name, name: TextEditingController(text: l.name), colour: l.colour)];
  String error = '';
  bool busy = false;

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final s = widget.state, now = s.clock();
    setState(() => error = '');
    try {
      final next = s.labels.changed(now, [for (final r in rows) (name: r.name.text, colour: r.colour)]);
      setState(() => busy = true);
      final renames = {for (final r in rows) if (r.was != null && r.was != r.name.text.trim()) r.was!: r.name.text.trim()};
      // The tasks first: if one does not save, the old name is still in the list.
      for (final t in renamedTasks(s.latest, renames, now)) {
        await s.save(t);
      }
      await s.save(next);
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } on ArgumentError catch (e) {
      setState(() {
        error = '${e.message}';
        busy = false;
      });
    }
  }

  String _name(int i) => rows[i].name.text.isEmpty ? 'label ${i + 1}' : rows[i].name.text;

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return SheetBody('Labels', [
      Text('A label taken out of this list stays on the tasks that have it.', style: TextStyle(fontSize: 15, color: p.muted)),
      const SizedBox(height: 8),
      for (final (i, r) in rows.indexed)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(children: [
            IconButton(
              tooltip: 'Colour of ${_name(i)}: ${labelColourName[r.colour]}',
              icon: _dot(r.colour),
              onPressed: () async {
                final c = await pickOne<String>(context, title: 'Colour', current: r.colour, options: [for (final x in labelColours) (x, labelColourName[x]!, _dot(x))]);
                if (c != null && mounted) setState(() => rows[i] = (was: r.was, name: r.name, colour: c));
              },
            ),
            Expanded(child: Field(r.name, 'Name', maxLength: maxLabel)),
            IconButton(tooltip: 'Take out ${_name(i)}', icon: const Icon(Icons.close), onPressed: () => setState(() => rows.removeAt(i))),
          ]),
        ),
      Align(
        alignment: Alignment.centerLeft,
        child: QuickButton('Add a label', onPressed: () => setState(() => rows.add((was: null, name: TextEditingController(), colour: labelColours[rows.length % labelColours.length])))),
      ),
      ErrorText(error),
      const SizedBox(height: 12),
      FilledButton(onPressed: busy ? null : _save, child: Text(busy ? 'Saving…' : 'Save')),
    ]);
  }
}
