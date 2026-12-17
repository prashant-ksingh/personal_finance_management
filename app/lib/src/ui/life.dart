// Health's other parts: water, mood, habits, food, groceries and the week's meals. Everything works
// with no setup; "Customise" is where it is used, never a first step. Same rules as the website.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../life.dart';
import '../model.dart';
import 'common.dart';
import 'home.dart';
import 'search.dart';
import 'theme.dart';

num? _num(String t) => t.trim().isEmpty ? null : (num.tryParse(t.replaceAll(',', '').trim()) ?? double.nan);

/// Saves, and says in words what went wrong.
Future<bool> _keep(BuildContext context, Future<void> Function() work, [String? done]) async {
  try {
    await work();
    doneFeel();
    if (done != null && context.mounted) toast(context, done);
    return true;
  } catch (e) {
    if (context.mounted) toast(context, _why(e));
    return false;
  }
}

String _why(Object e) => switch (e) {
      ArgumentError e => '${e.message}',
      StateError e => e.message,
      _ => 'It was not saved. Try again.',
    };

Future<void> _openSheet(BuildContext context, Widget sheet) =>
    showModalBottomSheet<void>(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => sheet);

/// The padding, title and scrolling every sheet here has.
class _Sheet extends StatelessWidget {
  const _Sheet(this.title, this.children);
  final String title;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            Semantics(header: true, child: Text(title, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: Pal.of(context).text))),
            const SizedBox(height: 10),
            ...children,
          ]),
        ),
      );
}

Widget _label(BuildContext context, String t) => Padding(
      padding: const EdgeInsets.only(top: 14, bottom: 6),
      child: Text(t, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Pal.of(context).muted)),
    );

Widget _chips<T>(List<(T, String)> items, T selected, void Function(T) pick) => Wrap(spacing: 8, runSpacing: 8, children: [
      for (final (v, l) in items)
        ChoiceChip(
          label: Text(l),
          selected: v == selected,
          showCheckmark: false,
          materialTapTargetSize: MaterialTapTargetSize.padded,
          onSelected: (_) {
            tapFeel();
            pick(v);
          },
        ),
    ]);

Widget _big(BuildContext context, String big, String small) {
  final p = Pal.of(context);
  return Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Text.rich(TextSpan(children: [
      TextSpan(text: '$big ', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: p.text)),
      TextSpan(text: small, style: TextStyle(fontSize: 15, color: p.muted)),
    ])),
  );
}

Future<String?> _askLine(BuildContext context, String title, String label, {String initial = '', bool number = false}) {
  final t = TextEditingController(text: initial);
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Field(t, label, number: number, autofocus: true, onSubmitted: (v) => Navigator.of(ctx).pop(v)),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(t.text), child: const Text('Save')),
      ],
    ),
  );
}

// ------------------------------------------------------------------ the way to each part

class LifeLinks extends StatelessWidget {
  const LifeLinks({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final plan = state.planner;
    return Panel(children: [
      Wrap(spacing: 8, runSpacing: 8, children: [
        QuickButton('✓ Habits', onPressed: () => openPage(context, state, (s) => HabitsPage(state: s))),
        if (plan.on('food')) QuickButton('🍽 Food', onPressed: () => openPage(context, state, (s) => FoodPage(state: s))),
        if (plan.on('groceries') || plan.on('mealPlan')) QuickButton('🛒 Groceries & meals', onPressed: () => openPage(context, state, (s) => GroceriesPage(state: s))),
      ]),
      const SizedBox(height: 10),
      OutlinedButton(onPressed: () => _openSheet(context, _PlannerSheet(state: state)), child: const Text('Customise your planner')),
    ]);
  }
}

// ------------------------------------------------------------------ water and mood

/// The newest log of the day; of two in the same instant, the one added later.
HealthLog? _lastOf(AppState s, String kind) {
  final today = localDay(s.clock());
  HealthLog? best;
  for (final l in s.healthLogs) {
    if (l.kind == kind && l.day == today && (best == null || l.created.compareTo(best.created) >= 0)) best = l;
  }
  return best;
}

class WaterPanel extends StatelessWidget {
  const WaterPanel({super.key, required this.state});
  final AppState state;

  Future<void> _add(BuildContext context, num? ml, [String note = '']) => _keep(context, () async {
        final now = state.clock();
        await state.save(HealthLog.fresh(kind: 'water', day: localDay(now), value: ml ?? 0, note: note, now: now, id: state.newId()));
      });

  @override
  Widget build(BuildContext context) {
    final w = waterToday(state.healthLogs, state.targets, localDay(state.clock()));
    final last = _lastOf(state, 'water');
    return Panel(children: [
      PanelHead('Water today', trailing: TextButton(onPressed: () => _openSheet(context, PortionsSheet(state: state, use: 'water')), child: const Text('Customise', semanticsLabel: 'Customise water'))),
      _big(context, litres(w.ml), 'of ${litres(w.goal)}'),
      Bar(w.ml / w.goal),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final ml in waterSteps) QuickButton('+$ml ml', onPressed: () => _add(context, ml)),
        for (final x in portionsFor(state.portions, 'water')) QuickButton('${x.icon == null ? '' : '${x.icon} '}${x.name} · ${nice(x.amount)} ml', onPressed: () => _add(context, x.amount, x.name)),
        QuickButton('Other…', onPressed: () async {
          final t = await _askLine(context, 'Water', 'How many ml?', number: true);
          if (t != null && context.mounted) await _add(context, _num(t));
        }),
        if (last != null) QuickButton('Undo ${nice(last.value)} ml', onPressed: () => _keep(context, () => state.save(last.takenBack(state.clock())))),
      ]),
    ]);
  }
}

const moods = ['Very low', 'Low', 'Okay', 'Good', 'Very good'];
const _faces = ['😞', '🙁', '😐', '🙂', '😄'];

class MoodPanel extends StatelessWidget {
  const MoodPanel({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final last = _lastOf(state, 'mood');
    return Panel(children: [
      PanelHead('Mood now', sub: last == null ? 'Not noted today' : 'Last today: ${moods[last.value.toInt() - 1]}${last.note.isEmpty ? '' : ', ${last.note}'}'),
      Row(children: [
        for (var i = 0; i < 5; i++)
          Expanded(
            child: Semantics(
              button: true,
              selected: last?.value == i + 1,
              label: moods[i],
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () async {
                  tapFeel();
                  final word = await _askLine(context, '${moods[i]} ${_faces[i]}', 'A word about it (optional)');
                  if (word == null || !context.mounted) return;
                  await _keep(context, () async {
                    final now = state.clock();
                    await state.save(HealthLog.fresh(kind: 'mood', day: localDay(now), value: i + 1, note: word, now: now, id: state.newId()));
                  });
                },
                child: ExcludeSemantics(
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 56),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: last?.value == i + 1 ? p.blueSoft : null, borderRadius: BorderRadius.circular(14)),
                    child: Text(_faces[i], style: const TextStyle(fontSize: 28)),
                  ),
                ),
              ),
            ),
          ),
      ]),
    ]);
  }
}

// ------------------------------------------------------------------ my portions

const _icons = ['', '🟢', '🔵', '🔴', '🟡', '☕', '🥛', '🍱', '🥣', '🍎'];

class PortionsSheet extends StatefulWidget {
  const PortionsSheet({super.key, required this.state, required this.use});
  final AppState state;
  final String use;
  @override
  State<PortionsSheet> createState() => _PortionsSheetState();
}

class _PortionsSheetState extends State<PortionsSheet> {
  final name = TextEditingController(), amount = TextEditingController(), protein = TextEditingController(), kcal = TextEditingController();
  late String unit = widget.use == 'water' ? 'ml' : 'g';
  String icon = '', error = '';
  Portion? editing;

  void _fill(Portion? x) => setState(() {
        editing = x;
        name.text = x?.name ?? '';
        amount.text = x == null ? '' : '${x.amount}';
        protein.text = x?.protein == null ? '' : '${x!.protein}';
        kcal.text = x?.kcal == null ? '' : '${x!.kcal}';
        unit = x?.unit ?? (widget.use == 'water' ? 'ml' : 'g');
        icon = x?.icon ?? '';
        error = '';
      });

  Future<void> _try(Future<void> Function() work) async {
    try {
      await work();
    } catch (e) {
      if (mounted) setState(() => error = _why(e));
    }
  }

  Future<void> _save() => _try(() async {
        final s = widget.state, now = s.clock(), old = editing;
        final ic = icon.isEmpty ? null : icon;
        await s.save(old == null
            ? Portion.fresh(use: widget.use, name: name.text, amount: _num(amount.text), unit: unit, protein: _num(protein.text), kcal: _num(kcal.text), icon: ic, now: now, id: s.newId())
            : old.changed(now, {'name': name.text, 'amount': _num(amount.text) ?? 0, 'unit': unit, 'protein': _num(protein.text), 'kcal': _num(kcal.text), 'icon': ic}));
        doneFeel();
        if (mounted) _fill(null);
      });

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.state,
        builder: (context, _) {
          final s = widget.state, p = Pal.of(context), water = widget.use == 'water';
          final mine = allPortions(s.portions, widget.use);
          return _Sheet(water ? 'My bottles and mugs' : 'My portions', [
            Text('They show as one-tap buttons. Changing one never changes what you already logged.', style: TextStyle(fontSize: 15, color: p.muted)),
            for (final (i, x) in mine.indexed)
              Line(
                title: '${x.icon == null ? '' : '${x.icon} '}${x.name}',
                sub: '${measure(x.amount, x.unit)}${x.hidden ? ' · hidden' : ''}',
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (i > 0)
                    IconButton(
                      icon: const Icon(Icons.arrow_upward),
                      tooltip: 'Move ${x.name} up',
                      onPressed: () => _try(() async {
                        final above = mine[i - 1], now = s.clock();
                        await s.save(x.changed(now, {'order': above.order}));
                        await s.save(above.changed(now, {'order': x.order == above.order ? above.order + 1 : x.order}));
                      }),
                    ),
                  IconButton(icon: const Icon(Icons.edit_outlined), tooltip: 'Edit ${x.name}', onPressed: () => _fill(x)),
                  IconButton(
                    icon: Icon(x.hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                    tooltip: '${x.hidden ? 'Show' : 'Hide'} ${x.name}',
                    onPressed: () => _try(() => s.save(x.changed(s.clock(), {'hidden': x.hidden ? null : true}))),
                  ),
                ]),
              ),
            _label(context, editing == null ? 'ADD ONE' : 'CHANGE ${editing!.name.toUpperCase()}'),
            Field(name, water ? 'Name, like Green tin bottle' : 'Name, like My steel tiffin', maxLength: 60),
            Field(amount, water ? 'Holds (ml)' : 'How much', number: true),
            if (!water) ...[
              const SizedBox(height: 8),
              _chips([for (final u in units) (u, u)], unit, (v) => setState(() => unit = v)),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: Field(protein, 'Protein, g', number: true)),
                const SizedBox(width: 8),
                Expanded(child: Field(kcal, 'kcal', number: true)),
              ]),
            ],
            _label(context, 'ICON'),
            _chips([for (final x in _icons) (x, x.isEmpty ? 'None' : x)], icon, (v) => setState(() => icon = v)),
            ErrorText(error),
            const SizedBox(height: 14),
            FilledButton(onPressed: _save, child: Text(editing == null ? 'Add it' : 'Save the change')),
            if (editing != null) TextButton(onPressed: () => _fill(null), child: const Text('Cancel')),
          ]);
        },
      );
}

// ------------------------------------------------------------------ the planner

class _PlannerSheet extends StatefulWidget {
  const _PlannerSheet({required this.state});
  final AppState state;
  @override
  State<_PlannerSheet> createState() => _PlannerSheetState();
}

class _PlannerSheetState extends State<_PlannerSheet> {
  late List<String> off = [...widget.state.planner.off], own = [...widget.state.planner.own];
  final name = TextEditingController();
  String error = '';

  void _try(VoidCallback work) {
    try {
      work();
      setState(() => error = '');
    } catch (e) {
      setState(() => error = _why(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context), s = widget.state;
    return _Sheet('Customise your planner', [
      Text('Switch parts on or off. Nothing you wrote is lost when a part is off.', style: TextStyle(fontSize: 15, color: p.muted)),
      for (final x in plannerParts)
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(plannerLabel[x]!, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          value: !off.contains(x),
          onChanged: (on) => setState(() => on ? off.remove(x) : off.add(x)),
        ),
      _label(context, 'YOUR OWN PARTS'),
      for (final x in own) Line(title: x, trailing: IconButton(icon: const Icon(Icons.close), tooltip: 'Remove the part $x', onPressed: () => setState(() => own.remove(x)))),
      if (own.isNotEmpty) const SizedBox(height: 10),
      if (own.length < maxOwnParts)
        Row(children: [
          Expanded(child: Field(name, 'A new part, like Gym log')),
          const SizedBox(width: 8),
          QuickButton('Add part', onPressed: () => _try(() {
                // The rules check the name; nothing is saved until Save.
                own = [...s.planner.changed(s.clock(), off: off, own: [...own, name.text]).own];
                name.clear();
              })),
        ]),
      ErrorText(error),
      const SizedBox(height: 14),
      FilledButton(
        onPressed: () async {
          final ok = await _keep(context, () => s.save(s.planner.changed(s.clock(), off: off, own: own)));
          if (ok && context.mounted) Navigator.of(context).pop();
        },
        child: const Text('Save'),
      ),
      Wrap(alignment: WrapAlignment.center, children: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
        TextButton(
          onPressed: () => setState(() {
            off = [...Planner.basic.off];
            own = [];
          }),
          child: const Text('Back to basic'),
        ),
      ]),
    ]);
  }
}

// ------------------------------------------------------------------ habits

class HabitsPage extends StatefulWidget {
  const HabitsPage({super.key, required this.state});
  final AppState state;
  @override
  State<HabitsPage> createState() => _HabitsPageState();
}

class _HabitsPageState extends State<HabitsPage> {
  bool yesterday = false;

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context);
    final now = s.clock();
    final day = localDay(yesterday ? DateTime(now.year, now.month, now.day - 1, 12) : now);
    final groups = habitGroups(s.habits, s.planner).where((g) => g.habits.isNotEmpty).toList();
    final away = s.habits.where((h) => h.status == 'archived').toList();
    return SubPage(
      title: 'Habits',
      search: SearchField(state: s, tab: 'health'),
      kicker: 'Health',
      fab: FloatingActionButton.extended(onPressed: () => _openSheet(context, _HabitSheet(state: s)), icon: const Icon(Icons.add), label: const Text('New habit')),
      children: [
        _chips([(false, 'Today'), (true, 'Yesterday')], yesterday, (v) => setState(() => yesterday = v)),
        const SizedBox(height: 8),
        if (groups.isEmpty) Panel(children: [Text('No habits yet. Add one: there are ideas to start with.', style: TextStyle(color: p.muted, fontSize: 15))]),
        for (final g in groups)
          Panel(children: [
            PanelHead(g.title),
            for (final h in g.habits) _HabitRow(s, h, day, divider: h != g.habits.last),
          ]),
        if (away.isNotEmpty)
          Panel(children: [
            const PanelHead('Put away'),
            for (final h in away) Line(title: h.name, divider: h != away.last, trailing: TextButton(onPressed: () => _keep(context, () => s.save(h.withStatus('active', s.clock()))), child: Text('Bring back', semanticsLabel: 'Bring back ${h.name}'))),
          ]),
      ],
    );
  }
}

String _days(int k) => '$k ${k == 1 ? 'day' : 'days'}';

class _HabitRow extends StatelessWidget {
  const _HabitRow(this.s, this.h, this.day, {required this.divider});
  final AppState s;
  final Habit h;
  final String day;
  final bool divider;

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final st = habitState(h, s.habitTicks, day);
    final notYet = day.compareTo(h.start) < 0;
    Future<bool> tick(bool done) => _keep(context, () => s.save(HabitTick.fresh(h.id, day, done, s.clock(), s.newId())));
    final line = notYet
        ? 'Starts ${dayWords(h.start, localDay(s.clock()))}'
        : switch (h.mode) {
            'without' => 'Next goal ${_days(st.next!)} · longest ${_days(st.best)}',
            'daily' => '${st.run > 0 ? '${_days(st.run)} in a row' : 'Not started'}${st.best > 0 ? ' · best ${_days(st.best)}' : ''}',
            _ => switch (st.state) {
                'won' => 'Level ${st.level} done: all ${h.days} days',
                'over' => 'Over: ${st.count} of ${h.days} days done',
                _ => 'Level ${st.level} · day ${st.day} of ${h.days} · ${st.count} done',
              },
          };
    final next = h.mode != 'challenge' || st.state == 'running' ? null : (st.state == 'won' ? (h.days == 30 ? 30 : challenges[challenges.indexOf(h.days!) + 1]) : h.days!);
    return Container(
      decoration: BoxDecoration(border: divider ? Border(bottom: BorderSide(color: p.line)) : null),
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          if (h.mode == 'without')
            Disc('${st.run}', bg: p.blueSoft, fg: p.blueInk)
          else
            SizedBox(width: 48, height: 48, child: Checkbox(value: st.doneToday, semanticLabel: h.name, onChanged: notYet ? null : (v) => tick(v!))),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(h.name, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.text)),
              Text(h.mode == 'without' && !notYet ? '${_days(st.run)} without. $line' : line, style: TextStyle(fontSize: 14, color: p.muted)),
            ]),
          ),
          IconButton(icon: const Icon(Icons.edit_outlined), tooltip: 'Edit ${h.name}', onPressed: () => _openSheet(context, _HabitSheet(state: s, edit: h))),
        ]),
        if (h.mode == 'challenge' && !notYet) Padding(padding: const EdgeInsets.fromLTRB(58, 4, 12, 4), child: Bar(st.count! / h.days!)),
        if (h.mode == 'without' && !notYet)
          Align(
            alignment: Alignment.centerLeft,
            child: Padding(
              padding: const EdgeInsets.only(left: 46),
              child: TextButton(onPressed: () => tick(st.slipped), child: Text(st.slipped ? 'Undo the slip' : 'I slipped', semanticsLabel: '${st.slipped ? 'Undo the slip' : 'I slipped'}: ${h.name}')),
            ),
          ),
        if (next != null)
          Align(
            alignment: Alignment.centerLeft,
            heightFactor: 1.2,
            child: QuickButton(st.state == 'won' ? 'Start the $next-day challenge' : 'Try the $next days again', onPressed: () => _keep(context, () async {
                  final now = s.clock();
                  await s.save(Habit.fresh(name: h.name, mode: 'challenge', when: h.when, part: h.part, start: localDay(now), days: next, area: h.area, now: now, id: s.newId()));
                  await s.save(h.withStatus('archived', now));
                })),
          ),
      ]),
    );
  }
}

class _HabitSheet extends StatefulWidget {
  const _HabitSheet({required this.state, this.edit});
  final AppState state;
  final Habit? edit;
  @override
  State<_HabitSheet> createState() => _HabitSheetState();
}

class _HabitSheetState extends State<_HabitSheet> {
  late final name = TextEditingController(text: widget.edit?.name ?? '');
  late String mode = widget.edit?.mode ?? 'daily', area = widget.edit?.area ?? 'personal';

  /// One choice for the routine or the group: "when:morning", "part:Gym log".
  late String group = widget.edit?.part == null ? 'when:${widget.edit?.when ?? 'any'}' : 'part:${widget.edit!.part}';
  int days = 7;
  late String start = localDay(widget.state.clock());
  String error = '';

  Future<void> _save() async {
    final s = widget.state, now = s.clock(), old = widget.edit;
    final when = group.startsWith('when:') ? group.substring(5) : 'any';
    final part = group.startsWith('part:') ? group.substring(5) : null;
    try {
      await s.save(old == null
          ? Habit.fresh(name: name.text, mode: mode, when: when, part: part, start: start, days: mode == 'challenge' ? days : null, area: area, now: now, id: s.newId())
          : old.named(now, name: name.text, when: when, part: part));
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      if (mounted) setState(() => error = _why(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state, old = widget.edit, today = localDay(s.clock());
    final parts = {...plannerGroups(s.planner), ?old?.part};
    return _Sheet(old == null ? 'New habit' : 'Change the habit', [
      if (old == null) ...[
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final i in habitIdeas)
            QuickButton(i.name, onPressed: () => setState(() {
                  name.text = i.name;
                  mode = i.mode;
                  group = 'when:${i.when}';
                  days = i.days;
                })),
        ]),
        const SizedBox(height: 12),
      ],
      Field(name, 'Name', maxLength: 80),
      if (old == null) ...[
        _label(context, 'KIND'),
        _chips([for (final m in habitModes) (m, habitModeLabel[m]!)], mode, (v) => setState(() => mode = v)),
        if (mode == 'challenge') ...[
          _label(context, 'LENGTH'),
          _chips([for (final (i, d) in challenges.indexed) (d, '$d days (level ${i + 1})')], days, (v) => setState(() => days = v)),
        ],
      ],
      _label(context, 'GROUP'),
      _chips([for (final w in habitWhens) ('when:$w', habitWhenLabel[w]!), for (final x in parts) ('part:$x', x)], group, (v) => setState(() => group = v)),
      if (old == null) ...[
        _label(context, mode == 'without' ? 'SINCE' : 'START'),
        OutlinedButton.icon(
          icon: const Icon(Icons.event_outlined),
          label: Text(dayWords(start, today)),
          onPressed: () async {
            final now = s.clock();
            final d = await showDatePicker(context: context, initialDate: DateTime.parse('${start}T12:00:00'), firstDate: DateTime(now.year - 10), lastDate: mode == 'without' ? now : DateTime(now.year + 1, now.month, now.day));
            if (d != null) setState(() => start = localDay(d));
          },
        ),
        _label(context, 'AREA'),
        _chips([for (final a in areas) (a, areaLabel[a]!)], area, (v) => setState(() => area = v)),
      ],
      ErrorText(error),
      const SizedBox(height: 14),
      FilledButton(onPressed: _save, child: Text(old == null ? 'Add habit' : 'Save')),
      if (old != null)
        TextButton(
          onPressed: () async {
            final ok = await _keep(context, () => s.save(old.withStatus('archived', s.clock())));
            if (ok && context.mounted) Navigator.of(context).pop();
          },
          child: const Text('Put it away'),
        ),
    ]);
  }
}

// ------------------------------------------------------------------ food

class FoodPage extends StatefulWidget {
  const FoodPage({super.key, required this.state});
  final AppState state;
  @override
  State<FoodPage> createState() => _FoodPageState();
}

class _FoodPageState extends State<FoodPage> {
  /// Days back from today.
  int back = 0;

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context), now = s.clock(), today = localDay(now);
    final day = localDay(DateTime(now.year, now.month, now.day - back, 12));
    final f = foodOn(s.meals, s.targets, day);
    final mine = portionsFor(s.portions, 'food');
    int? cost(Meal m) => m.spendId == null ? null : s.latest.where((e) => e.id == m.spendId).firstOrNull?.amount;
    Future<void> remove(Meal m) async {
      if (m.spendId != null) {
        final yes = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text('Remove ${m.text}?'),
            content: const Text('The money you spent stays in Money.'),
            actions: [
              TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep it')),
              FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Remove the food')),
            ],
          ),
        );
        if (yes != true || !context.mounted) return;
      }
      await _keep(context, () => s.save(m.changed(s.clock(), {'removed': true})));
    }

    return SubPage(
      title: 'Food',
      search: SearchField(state: s, tab: 'health'),
      kicker: 'Health',
      fab: FloatingActionButton.extended(onPressed: () => _openSheet(context, MealSheet(state: s, day: day)), icon: const Icon(Icons.add), label: const Text('Add food')),
      children: [
        Panel(children: [
          Row(children: [
            IconButton(icon: const Icon(Icons.chevron_left), tooltip: 'The day before', onPressed: () => setState(() => back++)),
            Expanded(child: Text(dayWords(day, today), textAlign: TextAlign.center, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: p.text))),
            IconButton(icon: const Icon(Icons.chevron_right), tooltip: 'The day after', onPressed: back == 0 ? null : () => setState(() => back--)),
          ]),
          _big(context, '${nice(f.protein)} g', 'protein of ${nice(f.goal)} g${f.kcal == 0 ? '' : ' · ${nice(f.kcal)} kcal'}'),
          Bar(f.protein / f.goal),
        ]),
        Panel(children: [
          PanelHead('One tap', sub: mine.isEmpty ? 'Your own servings show here' : null, trailing: TextButton(onPressed: () => _openSheet(context, PortionsSheet(state: s, use: 'food')), child: const Text('Customise', semanticsLabel: 'Customise my portions'))),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final x in mine)
              QuickButton('${x.icon == null ? '' : '${x.icon} '}${x.name} · ${measure(x.amount, x.unit)}', onPressed: () => _keep(context, () async {
                    final at = s.clock();
                    await s.save(Meal.fresh(day: day, meal: mealNow(at), text: x.name, place: 'home', area: 'personal', amount: x.amount, unit: x.unit, protein: x.protein, kcal: x.kcal, now: at, id: s.newId()));
                  }, '${x.name} added')),
          ]),
        ]),
        Panel(children: [
          const PanelHead('Eaten'),
          if (f.meals.isEmpty) Text('Nothing written for this day.', style: TextStyle(color: p.muted, fontSize: 15)),
          for (final m in f.meals)
            Line(
              lead: Disc(const {'breakfast': '🌅', 'lunch': '🍛', 'snack': '🍎', 'dinner': '🌙'}[m.meal]!, bg: p.soft),
              title: m.text,
              sub: [
                mealLabel[m.meal],
                if (m.amount != null) measure(m.amount!, m.unit),
                if (m.protein != null) '${nice(m.protein!)} g protein',
                if (m.kcal != null) '${nice(m.kcal!)} kcal',
                m.place == 'home' ? 'Home' : 'Outside',
                if (cost(m) case final int c) rupees(c),
                areaLabel[m.area],
                if (m.photoId != null) 'photo on the website',
                ?m.note,
              ].join(' · '),
              divider: m != f.meals.last,
              trailing: Column(mainAxisSize: MainAxisSize.min, children: [
                IconButton(icon: const Icon(Icons.edit_outlined), tooltip: 'Edit ${m.text}', onPressed: () => _openSheet(context, MealSheet(state: s, day: day, edit: m))),
                IconButton(icon: const Icon(Icons.close), tooltip: 'Remove ${m.text}', onPressed: () => remove(m)),
              ]),
            ),
        ]),
      ],
    );
  }
}

class MealSheet extends StatefulWidget {
  const MealSheet({super.key, required this.state, required this.day, this.edit});
  final AppState state;
  final String day;
  final Meal? edit;
  @override
  State<MealSheet> createState() => _MealSheetState();
}

class _MealSheetState extends State<MealSheet> {
  late final old = widget.edit;
  late final what = TextEditingController(text: old?.text ?? '');
  late final amount = TextEditingController(text: old?.amount == null ? '' : '${old!.amount}');
  late final protein = TextEditingController(text: old?.protein == null ? '' : '${old!.protein}');
  late final kcal = TextEditingController(text: old?.kcal == null ? '' : '${old!.kcal}');
  late final note = TextEditingController(text: old?.note ?? '');
  final cost = TextEditingController(), reason = TextEditingController();
  late String meal = old?.meal ?? mealNow(widget.state.clock()), unit = old?.unit ?? 'g', place = old?.place ?? 'home', area = old?.area ?? 'personal';
  bool? needed;
  List<String> warnings = [];
  String error = '';
  bool busy = false;

  /// A food that was picked: another amount of it changes protein and kcal too.
  ({num amount, num? protein, num? kcal})? base;

  @override
  void initState() {
    super.initState();
    amount.addListener(_scale);
  }

  void _scale() {
    final b = base, k = _num(amount.text);
    if (b == null || k == null || !(k > 0)) return;
    final x = scaled(b.amount, b.protein, b.kcal, k);
    protein.text = x.protein == null ? '' : '${x.protein}';
    kcal.text = x.kcal == null ? '' : '${x.kcal}';
  }

  Future<void> _save() async {
    if (busy) return;
    final s = widget.state, now = s.clock();
    setState(() {
      busy = true;
      error = '';
    });
    try {
      // Checked before anything is saved, so a wrong number never leaves a lone spend behind.
      final m = Meal.fresh(day: widget.day, meal: meal, text: what.text, place: place, area: area, amount: _num(amount.text), unit: unit, protein: _num(protein.text), kcal: _num(kcal.text), note: note.text, now: now, id: s.newId());
      Entry? spend;
      if (cost.text.trim().isNotEmpty) {
        final paise = parseRupees(cost.text);
        if (paise == null || paise == 0) throw ArgumentError('Write the cost, like 250 or 1,200.50.');
        if (needed == null) throw ArgumentError('Was the spend needed? Pick one.');
        warnings = overLimits(s.latest, s.limits, widget.day.substring(0, 7), 'food', paise);
        if (warnings.isNotEmpty && reason.text.trim().isEmpty) throw ArgumentError('Write why it is worth it, then save.');
        spend = newEntry(area: area, kind: 'spend', text: m.text, now: now, id: s.newId(), day: widget.day, amount: paise, category: 'food', necessary: needed, overReason: warnings.isEmpty ? null : reason.text);
        await s.save(spend);
      }
      final before = old;
      if (before == null) {
        await s.save(spend == null ? m : Meal({...m.m, 'spendId': spend.id}));
      } else {
        await s.save(before.changed(now, {for (final k in ['meal', 'text', 'place', 'area', 'amount', 'unit', 'protein', 'kcal', 'note']) k: m.m[k], if (spend != null) 'spendId': spend.id}));
      }
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      if (mounted) {
        setState(() {
          error = _why(e);
          busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return _Sheet(old == null ? 'What did you eat?' : 'Change the food', [
      _chips([for (final m in mealKinds) (m, mealLabel[m]!)], meal, (v) => setState(() => meal = v)),
      const SizedBox(height: 10),
      Field(what, 'What'),
      if (old == null)
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          shape: const Border(),
          title: const Text('Common foods (rough guides)', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
          children: [
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final f in foods)
                QuickButton('${f.name} · ${measure(f.amount, f.unit)}', onPressed: () => setState(() {
                      base = (amount: f.amount, protein: f.protein, kcal: f.kcal);
                      what.text = f.name;
                      unit = f.unit;
                      amount.text = '${f.amount}';
                      _scale();
                    })),
            ]),
            const SizedBox(height: 10),
          ],
        ),
      const SizedBox(height: 10),
      Field(amount, 'How much (optional)', number: true),
      const SizedBox(height: 8),
      _chips([for (final u in units) (u, u)], unit, (v) => setState(() {
            unit = v;
            base = null;
          })),
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: Field(protein, 'Protein, g', number: true)),
        const SizedBox(width: 8),
        Expanded(child: Field(kcal, 'kcal', number: true)),
      ]),
      _label(context, 'WHERE'),
      _chips([('home', 'Home'), ('outside', 'Outside')], place, (v) => setState(() => place = v)),
      if (old?.spendId == null) ...[
        const SizedBox(height: 12),
        Field(cost, 'Cost, ₹ (optional)', number: true),
        ListenableBuilder(
          listenable: cost,
          builder: (context, _) => cost.text.trim().isEmpty
              ? const SizedBox.shrink()
              : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  const SizedBox(height: 4),
                  Text('Saved once; it shows in Money as a food spend.', style: TextStyle(fontSize: 14, color: p.muted)),
                  _label(context, 'WAS IT NEEDED?'),
                  _chips<bool?>([(true, 'Needed'), (false, 'Not needed')], needed, (v) => setState(() => needed = v)),
                ]),
        ),
        if (warnings.isNotEmpty) ...[
          const SizedBox(height: 10),
          for (final w in warnings) Text('⚠ $w', style: TextStyle(color: p.red, fontWeight: FontWeight.w700, fontSize: 15)),
          const SizedBox(height: 6),
          Field(reason, 'Why is it worth it?', lines: 2),
        ],
      ],
      _label(context, 'AREA'),
      _chips([for (final a in areas) (a, areaLabel[a]!)], area, (v) => setState(() => area = v)),
      const SizedBox(height: 12),
      Field(note, 'Note (optional)', lines: 2),
      ErrorText(error),
      const SizedBox(height: 14),
      FilledButton(onPressed: busy ? null : _save, child: Text(busy ? 'Saving…' : (old == null ? 'Add food' : 'Save the change'))),
    ]);
  }
}

// ------------------------------------------------------------------ groceries and the week's meals

class GroceriesPage extends StatefulWidget {
  const GroceriesPage({super.key, required this.state});
  final AppState state;
  @override
  State<GroceriesPage> createState() => _GroceriesPageState();
}

class _GroceriesPageState extends State<GroceriesPage> {
  final what = TextEditingController(), qty = TextEditingController();
  bool nextWeek = false;

  Future<void> _add() async {
    final s = widget.state;
    final ok = await _keep(context, () => s.save(Grocery.fresh(what.text, qty.text, s.clock(), s.newId())));
    if (!ok) return;
    what.clear();
    qty.clear();
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context), now = s.clock(), today = localDay(now);
    final list = s.groceries, got = list.where((g) => g.got).toList();
    final monday = now.day - (now.weekday - 1) + (nextWeek ? 7 : 0);
    final week = [for (var i = 0; i < 7; i++) localDay(DateTime(now.year, now.month, monday + i, 12))];
    return SubPage(
      title: 'Groceries & meals',
      search: SearchField(state: s, tab: 'health'),
      kicker: 'Health',
      children: [
        if (s.planner.on('groceries'))
          Panel(children: [
            PanelHead('Groceries', sub: '${list.length - got.length} to buy'),
            Field(what, 'What to buy'),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: Field(qty, 'How much (optional)', plain: true, onSubmitted: (_) => _add())),
              const SizedBox(width: 8),
              QuickButton('Add', strong: true, onPressed: _add),
            ]),
            const SizedBox(height: 6),
            for (final g in list)
              Row(children: [
                Expanded(
                  child: CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: g.got,
                    title: Text(g.text, style: TextStyle(fontSize: 16, color: g.got ? p.muted : p.text, decoration: g.got ? TextDecoration.lineThrough : null)),
                    subtitle: g.qty.isEmpty ? null : Text(g.qty, style: TextStyle(fontSize: 14, color: p.muted)),
                    onChanged: (v) => _keep(context, () => s.save(g.withGot(v!, s.clock()))),
                  ),
                ),
                IconButton(icon: const Icon(Icons.close), tooltip: 'Remove ${g.text}', onPressed: () => _keep(context, () => s.save(g.takenOff(s.clock())))),
              ]),
            if (got.isNotEmpty)
              TextButton(
                onPressed: () => _keep(context, () async {
                  for (final g in got) {
                    await s.save(g.takenOff(s.clock()));
                  }
                }),
                child: const Text('Clear what I got'),
              ),
          ]),
        if (s.planner.on('mealPlan')) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 14, 4, 8),
            child: Semantics(header: true, child: Text('Meals for the week', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: p.text))),
          ),
          _chips([(false, 'This week'), (true, 'Next week')], nextWeek, (v) => setState(() => nextWeek = v)),
          const SizedBox(height: 8),
          for (final d in week)
            Panel(children: [
              PanelHead('${weekdays[week.indexOf(d)]}, ${dayWords(d, today)}'),
              for (final m in mealKinds)
                Builder(builder: (context) {
                  final t = planFor(s.mealPlans, d, m);
                  return Line(
                    title: t.isEmpty ? mealLabel[m]! : t,
                    sub: t.isEmpty ? 'Tap to plan' : mealLabel[m],
                    semantic: 'Plan ${mealLabel[m]}, ${weekdays[week.indexOf(d)]}',
                    divider: m != mealKinds.last,
                    onTap: () async {
                      final v = await _askLine(context, '${mealLabel[m]}, ${weekdays[week.indexOf(d)]}', 'What to eat', initial: t);
                      if (v == null || v.trim() == t || !context.mounted) return;
                      await _keep(context, () => s.save(MealPlan.fresh(d, m, v, s.clock(), s.newId())));
                    },
                  );
                }),
            ]),
        ],
      ],
    );
  }
}
