// What's new in short steps, the setup list, and the row of pages on Today (owner 2026-12-17, D9 and D10).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../tour.dart';
import 'add.dart';
import 'common.dart';
import 'theme.dart';

class TourSheet extends StatefulWidget {
  const TourSheet({super.key});
  @override
  State<TourSheet> createState() => _TourSheetState();
}

class _TourSheetState extends State<TourSheet> {
  int i = 0;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), last = i == tourSteps.length - 1;
    return SheetBody("What's new", [
      Text('${i + 1} of ${tourSteps.length}', style: TextStyle(fontSize: 15, color: p.muted)),
      const SizedBox(height: 8),
      Text(tourSteps[i].$1, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: p.text)),
      const SizedBox(height: 4),
      Text(tourSteps[i].$2, style: TextStyle(fontSize: 16, color: p.text)),
      const SizedBox(height: 16),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: () => i == 0 ? Navigator.of(context).pop() : setState(() => i--), child: Text(i == 0 ? 'Skip' : 'Back'))),
        const SizedBox(width: 10),
        Expanded(child: FilledButton(onPressed: () => last ? Navigator.of(context).pop() : setState(() => i++), child: Text(last ? 'Done' : 'Next'))),
      ]),
    ]);
  }
}

Future<void> openTour(BuildContext context, AppState s) async {
  await openSheet(context, const TourSheet());
  await s.sawTour();
}

class SetupSheet extends StatelessWidget {
  const SetupSheet({super.key, required this.state, required this.onGo});
  final AppState state;
  final void Function(String key) onGo;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), steps = state.setup;
    return SheetBody('Set up your board', [
      Text('${steps.where((s) => s.done).length} of ${steps.length} done', style: TextStyle(fontSize: 15, color: p.muted)),
      for (final s in steps)
        Line(
          lead: s.done ? Icon(Icons.check_circle, color: p.green) : Icon(Icons.circle_outlined, color: p.muted),
          title: s.title,
          sub: s.done ? 'Done' : s.sub,
          trailing: s.done ? null : const Icon(Icons.chevron_right),
          onTap: s.done
              ? null
              : () {
                  Navigator.of(context).pop();
                  onGo(s.key);
                },
        ),
      const SizedBox(height: 12),
      OutlinedButton(
          onPressed: () {
            state.hideSetup();
            Navigator.of(context).pop();
          },
          child: const Text('Hide this')),
    ]);
  }
}

/// The pages that are not in the bar below, one tap away (D9).
class AppTiles extends StatelessWidget {
  const AppTiles(this.tiles, {super.key});
  final List<(IconData, String, VoidCallback)> tiles;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(children: [
        for (final (icon, name, go) in tiles)
          Expanded(
            child: Semantics(
              button: true,
              label: 'Open $name',
              excludeSemantics: true,
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: go,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Column(children: [
                    Container(width: 48, height: 48, decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(16)), child: Icon(icon, color: p.blue)),
                    const SizedBox(height: 4),
                    FittedBox(child: Text(name, style: TextStyle(fontSize: 14, color: p.text))),
                  ]),
                ),
              ),
            ),
          ),
      ]),
    );
  }
}

/// Where a setup step leads.
void goSetup(BuildContext context, AppState s, String key, {required VoidCallback profile, required VoidCallback money, required VoidCallback people}) => switch (key) {
      'finger' => profile(),
      'budget' => money(),
      'person' => people(),
      _ => openAdd(context, s, kind: 'spend'),
    };
