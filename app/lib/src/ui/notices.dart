// Notifications (owner 2026-12-17, D17): everything waiting, each opens its record or is put off.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../later.dart';
import '../on_top.dart';
import 'common.dart';
import 'home.dart';
import 'on_top.dart';
import 'search.dart';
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
              sub: 'Until: ${dayWords(state.later[r.key]!, localDay(now))}',
              trailing: TextButton(onPressed: () => state.putOffItem(r.key, 0), child: const Text('Show now')),
              divider: r != off.last,
            ),
        ]),
    ]);
  }
}

/// On top of Today: how much changed since this phone was last used (D3).
class CatchUpCard extends StatelessWidget {
  const CatchUpCard({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final n = state.newsUnread;
    if (n == 0) return const SizedBox.shrink();
    final p = Pal.of(context);
    return Panel(children: [
      Line(
        lead: Text('$n', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: p.blueInk)),
        title: 'Catch up',
        sub: '${n == 1 ? 'One thing' : '$n things'} changed since ${sinceWords(state)}',
        trailing: Icon(Icons.chevron_right, color: p.muted),
        onTap: () => openPage(context, state, (s) => CatchUpPage(state: s)),
        divider: false,
      ),
    ]);
  }
}

String sinceWords(AppState s) {
  final d = s.since!.toLocal(), time = '${'${d.hour}'.padLeft(2, '0')}:${'${d.minute}'.padLeft(2, '0')}';
  return '${dayWords(localDay(d), localDay(s.clock())).toLowerCase()}, $time';
}

class CatchUpPage extends StatefulWidget {
  const CatchUpPage({super.key, required this.state});
  final AppState state;
  @override
  State<CatchUpPage> createState() => _CatchUpPageState();
}

class _CatchUpPageState extends State<CatchUpPage> {
  bool all = false;

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context);
    final news = s.news;
    final unread = [for (final n in news) if (!s.newsRead.contains(n.key)) n];
    final shown = all ? news : unread;
    return SubPage(title: 'Catch up', kicker: s.since == null ? '' : 'Since ${sinceWords(s)}', children: [
      chipRow([(false, 'Unread ${unread.length}'), (true, 'All ${news.length}')], all, (v) => setState(() => all = v)),
      const SizedBox(height: 10),
      Panel(children: [
        if (shown.isEmpty) Text('You have seen everything.', style: TextStyle(fontSize: 16, color: p.muted)),
        for (final n in shown)
          Line(
            title: n.title,
            sub: n.sub,
            trailing: Icon(Icons.chevron_right, color: p.muted),
            onTap: () {
              s.readNews([n.key]);
              final doc = n.doc;
              if (doc != null) return openDoc(context, s, doc);
              openRow(context, s, (key: n.key, title: n.title, sub: n.sub, bad: false, tab: n.tab, card: n.card))?.call();
            },
            divider: n != shown.last,
          ),
      ]),
      if (unread.isNotEmpty) QuickButton('Mark all read', onPressed: () => s.readNews([for (final n in news) n.key])),
    ]);
  }
}
