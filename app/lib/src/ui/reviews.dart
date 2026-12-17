// Reviews (approved sample, 2026-12-15): the evening review in 4 steps (today in short, was each
// spend needed, decisions, approve tomorrow), and the longer reviews, each of which can be held
// now or marked Absent with a reason. A review cannot move out of its own period.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../model.dart';
import '../tasks.dart';
import 'add.dart';
import 'common.dart';
import 'home.dart';
import 'search.dart';
import 'theme.dart';
import 'weekly.dart';

class ReviewsPage extends StatefulWidget {
  const ReviewsPage({super.key, required this.state});
  final AppState state;
  @override
  State<ReviewsPage> createState() => _ReviewsPageState();
}

class _ReviewsPageState extends State<ReviewsPage> {
  int step = 0;
  final scroll = ScrollController();

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  /// Each step starts at the top of the page, so the new step is in sight.
  void _toStep(int n) {
    setState(() => step = n);
    if (scroll.hasClients) scroll.animateTo(0, duration: const Duration(milliseconds: 200), curve: Curves.easeOut);
  }
  final conclusion = TextEditingController();
  final overturnWhy = <String, TextEditingController>{};
  String error = '';

  AppState get s => widget.state;

  Future<void> _start() async {
    final now = s.clock();
    final r = currentReview(s.reviews, 'evening', now) ?? Review.fresh('evening', now, s.newId());
    try {
      if (r.version == 1 && !s.reviews.any((x) => x.id == r.id)) await s.save(r);
      await s.save(r.started(now));
      tapFeel();
      setState(() {
        step = 0;
        error = '';
      });
    } on ArgumentError catch (e) {
      setState(() => error = '${e.message}');
    }
  }

  Future<void> _finish(List<Entry> plan) async {
    final now = s.clock();
    final r = currentReview(s.reviews, 'evening', now);
    if (r == null) return;
    try {
      await s.save(r.finished(conclusion.text, now, plan: [for (final e in plan) e.id]));
      doneFeel();
      _toStep(0);
      if (mounted) toast(context, 'Evening review held. See you tomorrow.');
    } on ArgumentError catch (e) {
      setState(() => error = '${e.message}');
    }
  }

  Future<void> _absent(String period) async {
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text("Can't attend the ${periodLabel[period]!.toLowerCase()}"),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('It is recorded as Absent, with your reason.', style: TextStyle(fontSize: 15)),
          const SizedBox(height: 10),
          Field(reason, 'Why?', lines: 2, autofocus: true),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Mark absent')),
        ],
      ),
    );
    if (ok != true) return;
    final now = s.clock();
    try {
      var r = currentReview(s.reviews, period, now);
      if (r == null) {
        r = Review.fresh(period, now, s.newId());
        await s.save(r);
      }
      await s.save(r.absent(reason.text, now));
      if (mounted) toast(context, '${periodLabel[period]}: absent');
    } on ArgumentError catch (e) {
      if (mounted) toast(context, '${e.message}');
    }
  }

  Future<void> _holdNow(String period) async {
    final words = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(ctx).bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(periodLabel[period]!, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text('What went well, what to change, what the board decides.', style: TextStyle(fontSize: 15, color: Pal.of(ctx).muted)),
          const SizedBox(height: 12),
          Field(words, 'Conclusion', lines: 4, autofocus: true),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Save the review')),
        ]),
      ),
    );
    if (ok != true) return;
    final now = s.clock();
    try {
      var r = currentReview(s.reviews, period, now);
      if (r == null) {
        r = Review.fresh(period, now, s.newId());
        await s.save(r);
      }
      if (r.status == 'scheduled') {
        r = r.started(now);
        await s.save(r);
      }
      await s.save(r.finished(words.text, now));
      doneFeel();
      if (mounted) toast(context, '${periodLabel[period]} held');
    } on ArgumentError catch (e) {
      if (mounted) toast(context, '${e.message}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final now = s.clock();
    final today = localDay(now);
    final evening = currentReview(s.reviews, 'evening', now);
    final status = evening?.status ?? 'scheduled';
    final latest = s.latest;

    Widget body;
    if (status == 'done') {
      body = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Review complete.', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: p.text)),
        if ((evening!.conclusion ?? '').isNotEmpty) Text(evening.conclusion!, style: TextStyle(fontSize: 15, color: p.muted)),
        const SizedBox(height: 8),
        Tag('✓ Held today', color: p.green, bg: p.greenSoft),
      ]);
    } else if (status == 'absent') {
      body = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Absent today', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: p.text)),
        Text(evening!.absentReason ?? '', style: TextStyle(fontSize: 15, color: p.muted)),
      ]);
    } else if (status == 'scheduled') {
      body = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Tonight at 21:00', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: p.text)),
        Text('4 steps · about 10 minutes. You can start it now.', style: TextStyle(fontSize: 15, color: p.muted)),
        ErrorText(error),
        const SizedBox(height: 12),
        FilledButton(onPressed: _start, child: const Text('Start the evening review')),
        const SizedBox(height: 6),
        TextButton(onPressed: () => _absent('evening'), child: const Text("Can't attend tonight")),
      ]);
    } else {
      body = _steps(context, now, today, latest);
    }

    return ListView(
      controller: scroll,
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
      children: [
        const PageTitle('Reviews', kicker: 'Evening review · 21:00'),
        SearchField(state: s, tab: 'reviews'),
        Panel(children: [
          if (status == 'open')
            Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: Row(children: [
                for (var i = 0; i < 4; i++) ...[
                  Expanded(child: Container(height: 6, decoration: BoxDecoration(color: i <= step ? p.blue : p.soft, borderRadius: BorderRadius.circular(3)))),
                  if (i < 3) const SizedBox(width: 6),
                ],
              ]),
            ),
          body,
        ]),
        Panel(children: [
          Line(
            lead: Disc('▤', bg: p.blueSoft, fg: p.blueInk),
            title: 'Weekly sit-down',
            sub: 'Your week against its plan, and a summary for an AI',
            trailing: Icon(Icons.chevron_right, color: p.muted),
            onTap: () => openPage(context, s, (s) => SitdownPage(state: s)),
            divider: false,
          ),
        ]),
        Panel(children: [
          const PanelHead('Coming up'),
          for (final period in periods.skip(1)) _longReview(context, period, now),
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text('A review can move only within its own period; otherwise it is recorded as Absent, with a reason.', style: TextStyle(fontSize: 14, color: p.muted)),
          ),
        ]),
      ],
    );
  }

  Widget _longReview(BuildContext context, String period, DateTime now) {
    final p = Pal.of(context);
    final r = currentReview(s.reviews, period, now);
    final b = periodBounds(period, periodKey(period, now));
    final last = b.end.subtract(const Duration(days: 1));
    final when = '${last.day} ${monthsShort[last.month - 1]} 20:00';
    final sub = switch (r?.status) {
      'done' => 'Held',
      'absent' => 'Absent: ${r!.absentReason}',
      'open' => 'Open now',
      _ => period == 'monthly' ? '$when · bylaws can change' : when,
    };
    final closed = r?.status == 'done' || r?.status == 'absent';
    return Line(
      lead: Disc('◷', bg: p.blueSoft, fg: p.blueInk),
      title: periodLabel[period]!,
      sub: sub,
      trailing: closed
          ? Tag(r!.status == 'done' ? 'Held' : 'Absent', color: r.status == 'done' ? p.green : p.muted, bg: r.status == 'done' ? p.greenSoft : p.soft)
          : PopupMenuButton<String>(
              tooltip: 'Actions for the ${periodLabel[period]!.toLowerCase()}',
              icon: const Icon(Icons.more_horiz),
              onSelected: (v) => v == 'hold' ? _holdNow(period) : _absent(period),
              itemBuilder: (_) => const [
                PopupMenuItem(value: 'hold', height: 48, child: Text('Hold it now')),
                PopupMenuItem(value: 'absent', height: 48, child: Text("Can't attend")),
              ],
            ),
      divider: period != periods.last,
    );
  }

  Widget _steps(BuildContext context, DateTime now, String today, List<Entry> latest) {
    final p = Pal.of(context);
    final tasks = todayTasks(latest, today);
    final doneTasks = tasks.where((e) => taskStatus(e) == 'done').length;
    final open = tasks.where((e) => taskStatus(e) != 'done').toList();
    final spends = latest.where((e) => e.kind == 'spend' && e.day == today).toList()..sort((a, b) => a.created.compareTo(b.created));
    final spent = spends.fold<int>(0, (n, e) => n + (e.amount ?? 0));
    final decisions = s.decisions.where((d) => d.statusAt(now) == 'cooling' || d.statusAt(now) == 'binding').toList()..sort((a, b) => a.review != b.review ? (a.review ? -1 : 1) : b.startedAt.compareTo(a.startedAt));
    final tomorrow = nextDay(today);
    final plan = [
      ...scheduleFor(latest, tomorrow),
      ...board(latest).entries.where((c) => c.key == 'todo' || c.key == 'progress').expand((c) => c.value).where((e) => e.due == tomorrow),
    ];
    Widget next(String label, {bool enabled = true}) => Padding(
          padding: const EdgeInsets.only(top: 14),
          child: FilledButton(
            onPressed: enabled
                ? () {
                    tapFeel();
                    _toStep(step + 1);
                  }
                : null,
            child: Text(label),
          ),
        );

    switch (step) {
      case 0:
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const PanelHead('1 · Today in short'),
          Line(lead: const Disc('✓'), title: '$doneTasks of ${tasks.length} tasks done', sub: open.isEmpty ? 'All done' : '${open.length} can move to tomorrow'),
          Line(lead: const Disc('₹'), title: '${rupees(spent)} spent today', sub: '${spends.length} spends', divider: false),
          if (open.isNotEmpty)
            Align(
              alignment: Alignment.centerLeft,
              child: QuickButton('Move ${open.length} to tomorrow', onPressed: () async {
                for (final e in open) {
                  await s.save(updateTask(e, s.clock(), due: tomorrow));
                }
                if (context.mounted) toast(context, 'Moved ${open.length} to tomorrow');
              }),
            ),
          next('Next: spends'),
        ]);
      case 1:
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const PanelHead('2 · Was each spend needed?'),
          if (spends.isEmpty) Text('No spends today.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final e in spends)
            Line(
              lead: Disc(categoryIcon[e.category ?? 'other']!, bg: p.soft, fg: p.text),
              title: rupees(e.amount ?? 0),
              sub: [categoryLabel[e.category ?? 'other']!, if (e.text.isNotEmpty) e.text].join(' · '),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                QuickButton('Yes', on: e.necessary == true, onPressed: () => s.save(e.next(s.clock(), necessary: true))),
                const SizedBox(width: 4),
                QuickButton('No', on: e.necessary == false, onPressed: () => s.save(e.next(s.clock(), necessary: false))),
              ]),
            ),
          next('Next: decisions', enabled: spends.every((e) => e.necessary != null)),
          if (!spends.every((e) => e.necessary != null))
            Padding(padding: const EdgeInsets.only(top: 6), child: Text('Answer each spend to go on.', style: TextStyle(fontSize: 14, color: p.muted))),
        ]);
      case 2:
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const PanelHead('3 · Decisions'),
          if (decisions.isEmpty) Text('Nothing to decide tonight.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final d in decisions.take(5)) ...[
            Line(
              lead: Disc('§', bg: p.goldSoft, fg: p.gold),
              title: d.title,
              sub: d.statusAt(now) == 'cooling' ? 'Cooling · binds ${dayWords(localDay(d.bindingAt.toLocal()), today)} ${two(d.bindingAt.toLocal().hour)}:${two(d.bindingAt.toLocal().minute)}' : (d.review ? 'Binding · marked for review' : 'Binding'),
              divider: false,
            ),
            Wrap(spacing: 8, runSpacing: 8, children: [
              if (d.statusAt(now) == 'cooling')
                QuickButton('Withdraw', onPressed: () async {
                  try {
                    await s.save(d.withdrawn(s.clock()));
                  } on ArgumentError catch (e) {
                    if (context.mounted) toast(context, '${e.message}');
                  }
                }),
              if (d.statusAt(now) == 'binding')
                QuickButton('Overturn', onPressed: () => setState(() => overturnWhy.putIfAbsent(d.id, TextEditingController.new))),
            ]),
            if (overturnWhy[d.id] != null) ...[
              const SizedBox(height: 8),
              Field(overturnWhy[d.id]!, 'Why overturn it? (one line)'),
              Align(
                alignment: Alignment.centerRight,
                child: QuickButton('Overturn it', strong: true, onPressed: () async {
                  try {
                    await s.save(d.overturned(overturnWhy[d.id]!.text, s.clock(), inEveningReview: inReview(s.reviews, 'evening', s.clock())));
                    overturnWhy.remove(d.id);
                    if (context.mounted) toast(context, 'Overturned');
                  } on ArgumentError catch (e) {
                    if (context.mounted) toast(context, '${e.message}');
                  }
                }),
              ),
            ],
            Divider(color: p.line),
          ],
          next('Next: tomorrow'),
        ]);
      default:
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const PanelHead('4 · Approve tomorrow'),
          if (plan.isEmpty) Text('Nothing planned for tomorrow yet.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final e in plan)
            Line(lead: Disc(e.kind == 'schedule' ? (e.time ?? '').substring(0, 2) : '✓'), title: e.text, sub: e.kind == 'schedule' ? 'At ${e.time}' : 'Task', divider: e != plan.last),
          Align(alignment: Alignment.centerLeft, child: QuickButton('＋ Add for tomorrow', onPressed: () => openAdd(context, s, tomorrow: true))),
          const SizedBox(height: 10),
          Field(conclusion, 'One line on today (optional)'),
          ErrorText(error),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => _finish(plan), child: const Text('Approve and finish')),
          TextButton(onPressed: () => _toStep(0), child: const Text('Back to step 1')),
        ]);
    }
  }
}
