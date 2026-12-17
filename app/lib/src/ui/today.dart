// Today on the phone (approved sample, 2026-12-15): greeting, what is next, today's tasks (tap
// the box when done, swipe left for tomorrow, undo in the toast), money left, the schedule,
// today's notes and the evening review.

import 'package:flutter/semantics.dart';
import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../greetings.dart';
import '../model.dart';
import '../tasks.dart';
import '../widgets.dart';
import 'add.dart';
import 'common.dart';
import 'flow.dart';
import 'focus.dart';
import 'inbox.dart';
import 'more.dart';
import 'pending.dart';
import 'profile.dart';
import 'tour.dart';
import 'home.dart';
import 'notices.dart';
import 'numbers.dart';
import 'on_top.dart';
import 'people.dart';
import 'tasks_board.dart';
import 'private.dart';
import 'theme.dart';
import 'widgets.dart';

class TodayPage extends StatelessWidget {
  const TodayPage({super.key, required this.state, required this.go});
  final AppState state;
  final void Function(AppTab) go;

  @override
  Widget build(BuildContext context) {
    final s = state;
    final p = Pal.of(context);
    final now = s.clock();
    final day = localDay(now);
    final latest = s.latest;
    // Only what belongs to the chosen area; money, people and health stay whole, or their numbers would be wrong.
    final mine = latest.where((e) => inView(s.todayArea, e.area)).toList();
    final tasks = todayTasks(mine, day);
    final doneCount = tasks.where((e) => taskStatus(e) == 'done').length;
    final schedule = scheduleFor(mine, day);
    final hm = '${two(now.hour)}:${two(now.minute)}';
    final upcoming = schedule.where((e) => (e.time ?? '').compareTo(hm) >= 0).toList();
    final money = moneyLeft(latest, monthOf(now));
    final notes = mine.where((e) => e.day == day && e.kind == 'note').toList()..sort((a, b) => b.created.compareTo(a.created));
    final evening = currentReview(s.reviewsHeld, 'evening', now);
    final reviewOpen = evening == null || evening.status == 'scheduled' || evening.status == 'open';
    final hello = greet(now, s.profile.name);
    final contactDue = s.people.where((x) => dueForContact(x, s.contacts, now)).toList();

    return RefreshIndicator(
      onRefresh: s.syncNow,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
        children: [
          if (s.clash.isNotEmpty)
            Panel(children: [
              Text(s.clash, style: TextStyle(color: p.text, fontSize: 15, fontWeight: FontWeight.w600)),
              Align(alignment: Alignment.centerRight, child: TextButton(onPressed: s.clashSeen, child: const Text('OK'))),
            ]),
          if (s.syncNote.isNotEmpty)
            Panel(color: p.redSoft, children: [Text(s.syncNote, style: TextStyle(color: p.red, fontSize: 15, fontWeight: FontWeight.w600))]),
          PageTitle(hello.title, sub: hello.line, kicker: '${weekdays[now.weekday - 1]}, ${now.day} ${months[now.month - 1]}'),
          Semantics(container: true, label: 'Show on Today', child: chipRow(areaViews, s.todayArea, s.setTodayArea)),
          if (s.todayArea != 'both')
            Padding(padding: const EdgeInsets.only(top: 4), child: Text('Money, people and health show everything.', style: TextStyle(fontSize: 14, color: p.muted))),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (reviewOpen) QuickButton(now.hour >= 20 ? 'Evening review now' : 'Evening review at 21:00', strong: now.hour >= 20, onPressed: () => go(AppTab.reviews)),
            if (!s.tourSeen) QuickButton("What's new", onPressed: () => openTour(context, s)),
            if (!s.setupHidden && s.setup.any((x) => !x.done))
              QuickButton('Set up: ${s.setup.where((x) => x.done).length} of ${s.setup.length}',
                  onPressed: () => openSheet(
                      context,
                      SetupSheet(
                          state: s,
                          onGo: (k) => goSetup(context, s, k,
                              profile: () => openPage(context, s, (x) => ProfilePage(state: x)), money: () => go(AppTab.money), people: () => go(AppTab.people))))),
            QuickButton('Cards', onPressed: () => openSheet(context, TodayCardsSheet(state: s))),
            QuickButton('☑ Board', onPressed: () => openPage(context, s, (x) => TasksBoardPage(state: x))),
          ]),
          const SizedBox(height: 12),
          CatchUpCard(state: s),
          ...arranged({
            'apps': AppTiles([
              (Icons.view_kanban_outlined, 'Tasks', () => openPage(context, s, (x) => TasksBoardPage(state: x))),
              (Icons.hourglass_empty, 'Pending', () => openPage(context, s, (x) => PendingPage(state: x))),
              (Icons.timeline, 'Projects', () => openPage(context, s, (x) => ProjectsPage(state: x))),
              (Icons.favorite_border, 'Health', () => openPage(context, s, (x) => orPrivate(x, 'Health', HealthPage(state: x)))),
              (Icons.gavel, 'Decisions', () => openPage(context, s, (x) => DecisionsPage(state: x))),
              (Icons.inbox_outlined, 'Inbox', () => openPage(context, s, (x) => InboxPage(state: x))),
            ]),
            'next': _NextUp(state: s, next: upcoming.isNotEmpty ? upcoming.first : null, task: tasks.where((e) => taskStatus(e) != 'done').firstOrNull),
            'needs': OnTopPanel(state: s, tab: 'home'),
            'tasks': Panel(children: [
            PanelHead("Today's tasks", sub: '$doneCount of ${tasks.length} done', trailing: _Ring(tasks.isEmpty ? 0 : doneCount / tasks.length)),
            if (tasks.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text('Nothing due today. Add one with ＋.', style: TextStyle(color: p.muted, fontSize: 15))),
            for (final e in tasks) TaskTick(state: s, entry: e, day: day),
            if (tasks.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text("Tap the box when it's done · swipe left to move it to tomorrow", style: TextStyle(fontSize: 14, color: p.muted)),
              ),
          ]),
            // After the tasks: on a phone they would push what is due today off the first screen.
            'numbers': NumbersPanel(state: s, tab: 'home'),
            'money': Semantics(
            button: true,
            label: 'Money left this month: ${money.left == null ? rupees(money.spent) : rupees(money.left!)}. Open Finance',
            excludeSemantics: true,
            child: InkWell(
            borderRadius: BorderRadius.circular(radius),
            onTap: () => go(AppTab.money),
            child: Panel(color: p.dark ? p.blueSoft : p.blue, children: [
              Text('Money left this month', style: TextStyle(color: p.dark ? p.blueInk : Colors.white70, fontSize: 15)),
              const SizedBox(height: 2),
              Text(
                money.left == null ? rupees(money.spent) : rupees(money.left!),
                style: TextStyle(color: p.dark ? p.text : Colors.white, fontSize: 32, fontWeight: FontWeight.w800),
              ),
              Text(
                money.budget == null ? 'spent so far · set a budget in Finance' : 'of ${rupees(money.budget!)} · spent ${rupees(money.spent)}',
                style: TextStyle(color: p.dark ? p.blueInk : Colors.white70, fontSize: 14),
              ),
              if ((money.left ?? 0) > 0)
                Text('Today: up to ${rupees(leftToday(money.left!, now))} to stay inside the month', style: TextStyle(color: p.dark ? p.blueInk : Colors.white70, fontSize: 14)),
              if (money.budget != null) ...[const SizedBox(height: 10), Bar(money.budget! == 0 ? 1 : money.spent / money.budget!, bad: (money.left ?? 0) < 0)],
            ]),
          )),
            'flow': FlowPanel(state: s, onMore: () => go(AppTab.money)),
            'schedule': Panel(children: [
            PanelHead('Schedule', sub: schedule.isEmpty ? 'Nothing at a set time today' : '${schedule.length} today'),
            for (final e in schedule)
              Line(
                lead: SizedBox(width: 56, child: Text(e.time ?? '', style: TextStyle(fontWeight: FontWeight.w800, color: (e.time ?? '').compareTo(hm) < 0 ? p.muted : p.blue, fontSize: 16))),
                title: e.text,
                sub: areaLabel[e.area],
                divider: e != schedule.last,
              ),
          ]),
            if (contactDue.isNotEmpty)
            'people': Panel(children: [
              PanelHead('Keep in touch', sub: '${contactDue.length} due'),
              for (final x in contactDue.take(3))
                Line(lead: PersonDot(x), title: x.name, sub: x.relation, trailing: QuickButton('Open', onPressed: () => openPage(context, s, (y) => PersonPage(state: y, personId: x.id))), divider: x != contactDue.take(3).last),
            ]),
            if (notes.isNotEmpty)
            'notes': Panel(children: [
              const PanelHead('Notes today'),
              for (final e in notes) Line(title: e.text, sub: areaLabel[e.area], divider: e != notes.last),
            ]),
            'review': Panel(children: [
            Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(
                    evening?.status == 'done' ? 'Evening review held' : (evening?.status == 'absent' ? 'Evening review: absent' : 'Evening review at 21:00'),
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: p.text),
                  ),
                  Text([evening?.status == 'done' ? 'See you tomorrow.' : '4 steps · about 10 minutes', if (reviewStreak(s.reviewsHeld, now) > 1) '${reviewStreak(s.reviewsHeld, now)} evenings in a row'].join(' · '), style: TextStyle(fontSize: 14, color: p.muted)),
                ]),
              ),
              IconButton.filled(tooltip: 'Open the evening review', onPressed: () => go(AppTab.reviews), icon: const Icon(Icons.chevron_right), style: IconButton.styleFrom(minimumSize: const Size(48, 48))),
            ]),
          ]),
            'focus': FocusPanel(state: s, tasks: [for (final e in tasks) if (taskStatus(e) != 'done') e]),
            'stickies': StickiesPanel(state: s),
          }, s.widgets),
          Center(
            child: TextButton.icon(onPressed: () => openAdd(context, s), icon: const Icon(Icons.add), label: const Text('Add anything')),
          ),
        ],
      ),
    );
  }
}

/// The cards that have something to show, in his order, without the hidden ones.
List<Widget> arranged(Map<String, Widget> cards, WidgetPref pref) => [
      for (final k in arrange(todayCards.keys, pref))
        if (!pref.hidden.contains(k)) ?cards[k],
    ];

class _NextUp extends StatelessWidget {
  const _NextUp({required this.state, required this.next, required this.task});
  final AppState state;
  final Entry? next;
  final Entry? task;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final e = next ?? task;
    if (e == null) return const SizedBox.shrink();
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: LinearGradient(colors: p.hero),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('NEXT UP', style: TextStyle(color: Colors.white70, fontSize: 14, fontWeight: FontWeight.w800, letterSpacing: 1)),
        const SizedBox(height: 4),
        Text(e.text, style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
        Text(next != null ? '${areaLabel[e.area]} · reminder 10 min before' : '${areaLabel[e.area]} · task due today', style: const TextStyle(color: Colors.white70, fontSize: 14)),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(999)),
          child: Text(next != null ? 'Today ${e.time}' : 'Today', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15)),
        ),
        if (next == null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white70), minimumSize: const Size(48, 48)),
              onPressed: () => editTask(context, state, e),
              child: const Text('Open task'),
            ),
          ),
      ]),
    );
  }
}

class _Ring extends StatelessWidget {
  const _Ring(this.value);
  final double value;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return SizedBox(
      width: 44,
      height: 44,
      child: CircularProgressIndicator(value: value, strokeWidth: 5, backgroundColor: p.soft, color: p.blue, semanticsLabel: 'Done today', semanticsValue: '${(value * 100).round()}%'),
    );
  }
}

/// A task with a 48 px tick box; swipe left moves it to tomorrow. Both can be undone.
class TaskTick extends StatelessWidget {
  const TaskTick({super.key, required this.state, required this.entry, required this.day});
  final AppState state;
  final Entry entry;
  final String day;

  Future<void> _set(BuildContext context, Entry next, String message) async {
    final before = entry;
    await state.save(next);
    if (!context.mounted) return;
    toast(context, message, undo: () {
      state.save(updateTask(next, state.clock(), status: taskStatus(before), due: before.due, clearDue: before.due == null, blockedReason: before.blockedReason));
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final done = taskStatus(entry) == 'done';
    final row = Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(children: [
        Semantics(
          checked: done,
          label: done ? 'Not done: ${entry.text}' : 'Done: ${entry.text}',
          excludeSemantics: true,
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: () {
              doneFeel();
              _set(context, updateTask(entry, state.clock(), status: done ? 'todo' : 'done'), done ? 'Opened again' : 'Done. Well played.');
            },
            child: SizedBox(
              width: 48,
              height: 48,
              child: Center(
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 150),
                  width: 28,
                  height: 28,
                  decoration: BoxDecoration(
                    color: done ? p.green : null,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: done ? p.green : p.muted, width: 2),
                  ),
                  child: done ? Icon(Icons.check, size: 20, color: p.onBlue) : null,
                ),
              ),
            ),
          ),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            entry.text,
            style: TextStyle(fontSize: 16, color: done ? p.muted : p.text, decoration: done ? TextDecoration.lineThrough : null),
          ),
        ),
        const SizedBox(width: 8),
        areaTag(context, entry.area),
      ]),
    );
    if (done) return row;
    return Dismissible(
      key: ValueKey('tick-${entry.id}-${entry.version}'),
      direction: DismissDirection.endToStart,
      background: Container(
        alignment: Alignment.centerRight,
        padding: const EdgeInsets.only(right: 16),
        decoration: BoxDecoration(color: p.goldSoft, borderRadius: BorderRadius.circular(12)),
        child: Text('Tomorrow →', style: TextStyle(color: p.gold, fontWeight: FontWeight.w800, fontSize: 15)),
      ),
      confirmDismiss: (_) async {
        tapFeel();
        await _set(context, updateTask(entry, state.clock(), due: nextDay(day)), 'Moved to tomorrow');
        return false;
      },
      child: Semantics(
        customSemanticsActions: {
          const CustomSemanticsAction(label: 'Move to tomorrow'): () => _set(context, updateTask(entry, state.clock(), due: nextDay(day)), 'Moved to tomorrow'),
        },
        child: row,
      ),
    );
  }
}
