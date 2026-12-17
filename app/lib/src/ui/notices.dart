// Notifications (owner 2026-12-17, D17): everything waiting, each opens its record or is put off.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../later.dart';
import '../on_top.dart';
import 'common.dart';
import 'home.dart';
import 'on_top.dart';
import 'theme.dart';

class NoticesPage extends StatelessWidget {
  const NoticesPage({super.key, required this.state});
  final AppState state;

  Future<void> _later(BuildContext context, TopRow r) async {
    final days = await pickOne<int>(context, title: 'Show it again', options: [for (final (d, label) in laterChoices) (d, label, const Icon(Icons.schedule))]);
    if (days != null) await state.putOffItem(r.key, days);
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), now = state.clock();
    final open = state.waitingNow;
    final off = [for (final r in state.waiting) if (isLater(state.later, r.key, now)) r];
    return SubPage(title: 'Notifications', kicker: open.isEmpty ? 'Nothing new' : '${open.length} waiting', children: [
      if (open.isEmpty) Panel(children: [Text('Nothing new. You are up to date.', style: TextStyle(fontSize: 16, color: p.muted))]),
      if (open.isNotEmpty)
        Panel(children: [
          for (final r in open)
            Line(
              lead: Icon(r.bad ? Icons.error_outline : Icons.schedule, color: r.bad ? p.red : p.blueInk),
              title: r.title,
              sub: r.sub,
              trailing: IconButton(tooltip: 'Later: ${r.title}', icon: Icon(Icons.snooze, color: p.muted), onPressed: () => _later(context, r)),
              onTap: openRow(context, state, r),
              divider: r != open.last,
            ),
        ]),
      if (off.isNotEmpty)
        Panel(children: [
          Text('Put off', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: p.text)),
          for (final r in off)
            Line(
              lead: Icon(Icons.snooze, color: p.muted),
              title: r.title,
              sub: 'Back on ${dayWords(state.later[r.key]!, localDay(now))}',
              trailing: TextButton(onPressed: () => state.putOffItem(r.key, 0), child: const Text('Show now')),
              divider: r != off.last,
            ),
        ]),
    ]);
  }
}
