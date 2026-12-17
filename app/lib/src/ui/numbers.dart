// The four numbers at the top of a page, two by two (owner 2026-12-17, D33).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../numbers.dart';
import 'theme.dart';

class NumbersPanel extends StatelessWidget {
  const NumbersPanel({super.key, required this.state, required this.tab});
  final AppState state;
  final String tab;

  @override
  Widget build(BuildContext context) {
    final s = state;
    final rows = numbersFor(tab, now: s.clock(), latest: s.latest, pending: s.pending, people: s.people, contacts: s.contacts, projects: s.projects, reviews: s.reviews, health: s.healthLogs, targets: s.targets);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(children: [
        for (var i = 0; i < rows.length; i += 2) ...[
          if (i > 0) const SizedBox(height: 10),
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: _Tile(rows[i])),
              const SizedBox(width: 10),
              Expanded(child: _Tile(rows[i + 1])),
            ]),
          ),
        ],
      ]),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile(this.n);
  final Num n;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final style = TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: p.text, fontFeatures: const [FontFeature.tabularFigures()]);
    final value = n.value;
    return Semantics(
      container: true,
      label: '${n.label}: ${value == null ? 'nothing yet' : numWords(n.show, value)}, ${n.note}',
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(20)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(n.label, style: TextStyle(fontSize: 14, color: p.muted)),
          const SizedBox(height: 2),
          if (value == null)
            Text('—', style: style)
          else
            // Counts up when the page opens; with animations off it is simply there.
            TweenAnimationBuilder<double>(
              tween: Tween(begin: 0, end: value.toDouble()),
              duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 950),
              curve: Curves.easeOutCubic,
              builder: (_, v, _) => FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(numWords(n.show, n.show == 'rupees' && v != value ? (v / 100).round() * 100 : v), maxLines: 1, style: style)),
            ),
          const SizedBox(height: 2),
          Text(n.note, style: TextStyle(fontSize: 14, color: n.tone == 'bad' ? p.red : (n.tone == 'good' ? p.green : p.muted))),
        ]),
      ),
    );
  }
}
