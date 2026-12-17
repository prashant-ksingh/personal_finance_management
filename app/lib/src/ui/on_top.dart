// The "Needs you first" panel above each list (owner 2026-12-17, D28).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../later.dart';
import '../on_top.dart';
import 'common.dart';
import 'home.dart';
import 'more.dart';
import 'pending.dart';
import 'people.dart';
import 'private.dart';
import 'tasks_board.dart';
import 'theme.dart';

/// Opens the record a row is about; null when its card is right below on [tab].
VoidCallback? openRow(BuildContext context, AppState s, TopRow r, [String tab = '']) => switch (r.tab) {
      'pending' => () => openSheet(context, PendingSheet(state: s, id: r.card!)),
      'people' => () => openPage(context, s, (x) => PersonPage(state: x, personId: r.card!)),
      'projects' => () => openPage(context, s, (x) => TasksBoardPage(state: x, projectId: r.card)),
      'tasks' => () {
          final e = s.latest.where((e) => e.id == r.card).firstOrNull;
          if (e != null) editTask(context, s, e);
        },
      'decisions' when tab != 'decisions' => () => openPage(context, s, (x) => DecisionsPage(state: x)),
      'health' => () => openPage(context, s, (x) => orPrivate(x, 'Health', HealthPage(state: x))),
      'reviews' || 'money' when tab != r.tab => () {
          Navigator.of(context).popUntil((route) => route.isFirst);
          HomeShell.show(r.tab == 'money' ? AppTab.money : AppTab.reviews);
        },
      _ => null,
    };

class OnTopPanel extends StatefulWidget {
  const OnTopPanel({super.key, required this.state, required this.tab, this.few = 3, this.title = 'Needs you first'});
  final AppState state;
  final String tab;

  final String title;

  /// Rows shown before "Show more"; with 0 it is one line until it is opened.
  final int few;
  @override
  State<OnTopPanel> createState() => _OnTopPanelState();
}

class _OnTopPanelState extends State<OnTopPanel> {
  bool all = false;

  VoidCallback? _open(TopRow r) => openRow(context, widget.state, r, widget.tab);

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final home = widget.tab == 'home';
    // What is put off with "Later" leaves Today; on its own tab it stays.
    final rows = onTop(widget.tab, now: s.clock(), entries: s.latest, limits: s.limits, pending: s.pending, people: s.people, projects: s.projects, decisions: s.decisions)
        .where((r) => !home || !isLater(s.later, r.key, s.clock()))
        .toList();
    if (rows.isEmpty) return const SizedBox.shrink();
    final shown = all ? rows : rows.take(widget.few).toList();
    return Panel(children: [
      Text(widget.few == 0 ? '${widget.title}: ${rows.length}' : widget.title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: rows.any((r) => r.bad) ? p.red : p.text)),
      for (final r in shown)
        Line(
          lead: Icon(r.bad ? Icons.error_outline : Icons.schedule, color: r.bad ? p.red : p.blueInk),
          title: r.title,
          sub: r.sub,
          trailing: _open(r) == null ? null : Icon(Icons.chevron_right, color: p.muted),
          onTap: _open(r),
          divider: r != shown.last,
        ),
      if (rows.length > widget.few)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(48, 48), padding: EdgeInsets.zero),
            onPressed: () => setState(() => all = !all),
            child: Text(all ? 'Show fewer' : (widget.few == 0 ? 'Show them' : 'Show ${rows.length - widget.few} more')),
          ),
        ),
    ]);
  }
}
