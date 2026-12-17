// The one-box add sheet (approved sample, 2026-12-15): type anything, the sheet guesses what it
// is ("250 chai" a spend on food, "6pm gym" a schedule item, "call bank" a task) and every part
// of the guess can be changed before saving. Spends warn about limits and about the person.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../model.dart';
import '../parts.dart';
import '../smart.dart';
import '../tasks.dart';
import 'common.dart';
import 'home.dart';
import 'more.dart';
import 'pending.dart';
import 'people.dart';
import 'private.dart';
import 'theme.dart';

Future<void> openAdd(BuildContext context, AppState s, {String? kind, String? personId, String? area, bool tomorrow = false}) {
  tapFeel();
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => AddSheet(state: s, kind: kind, personId: personId, area: area, tomorrow: tomorrow),
  );
}

const _kindIcon = {'note': '📝', 'task': '✅', 'schedule': '🕒', 'spend': '₹', 'received': '＋'};
const categoryIcon = {'food': '🍽', 'transport': '🚕', 'bills': '🧾', 'family': '👪', 'health': '💊', 'work': '💼', 'shopping': '🛍', 'other': '•'};

class AddSheet extends StatefulWidget {
  const AddSheet({super.key, required this.state, this.kind, this.personId, this.area, this.tomorrow = false});
  final AppState state;
  final String? kind, personId, area;

  /// Opened to plan tomorrow: a task due tomorrow, or a time tomorrow, unless he picks another day.
  final bool tomorrow;
  @override
  State<AddSheet> createState() => _AddSheetState();
}

class _AddSheetState extends State<AddSheet> {
  final text = TextEditingController();
  final amount = TextEditingController();
  final reason = TextEditingController();
  final comment = TextEditingController();
  late String kind = widget.kind ?? (widget.tomorrow ? 'task' : 'note');
  late String area = widget.area ?? widget.state.todayArea;
  late String? personId = widget.personId;
  bool kindChosen = false, catChosen = false, personChosen = false, dayChosen = false;
  String category = 'other';
  String? time;
  late bool tomorrow = widget.tomorrow;
  bool? necessary;
  String priority = 'none';
  late String? due = widget.tomorrow ? nextDay(localDay(widget.state.clock())) : null;
  String? label;
  List<String> warnings = [];
  String error = '';
  bool busy = false;

  @override
  void initState() {
    super.initState();
    kindChosen = widget.kind != null;
    personChosen = widget.personId != null;
  }

  Map<String, String> get _names => {for (final x in widget.state.people) x.id: x.name};

  void _guess(String v) {
    final g = parseSmart(v, people: _names);
    setState(() {
      error = '';
      warnings = [];
      if (!kindChosen && g.kind != null) kind = g.kind!;
      if (g.amount != null && (kind == 'spend' || kind == 'received')) amount.text = formatRupees(g.amount!).replaceFirst('₹', '');
      if (!catChosen && g.category != null) category = g.category!;
      if (g.time != null) time = g.time;
      if (!dayChosen && g.kind == 'schedule') tomorrow = g.tomorrow || widget.tomorrow;
      if (!personChosen && g.personId != null) personId = g.personId;
    });
  }

  Person? get _person => widget.state.people.where((x) => x.id == personId).firstOrNull;

  final _once = Once();
  Future<void> _save() => _once(_saveNow);
  Future<void> _saveNow() async {
    final s = widget.state;
    final now = s.clock();
    final today = localDay(now);
    setState(() => error = '');
    int? paise;
    var words = text.text.trim();
    if (kind == 'spend' || kind == 'received') {
      paise = parseRupees(amount.text);
      if (paise == null || paise == 0) return setState(() => error = 'Write the amount, like 250 or 1,200.50.');
      final g = parseSmart(words, people: _names);
      if (g.kind == 'spend' && g.amount == paise) words = g.text;
      if (kind == 'received' && words.isEmpty && personId == null) return setState(() => error = 'Write what it was, like Salary.');
    }
    if (kind == 'spend') {
      final over = overLimits(s.latest, s.limits, monthOf(now), category, paise!);
      final person = _person;
      if (person != null) {
        final by = overPersonLimit(person, s.latest, monthOf(now), paise);
        if (by > 0) over.add('Over the limit for ${person.name} by ${rupees(by)}.');
        if (person.colour == 'red') over.add('${person.name} is marked Harmful.');
      }
      if (over.isNotEmpty && reason.text.trim().isEmpty) {
        return setState(() {
          warnings = over;
          error = 'Write why it is worth it, then save.';
        });
      }
    }
    try {
      final e = newEntry(
        area: area,
        kind: kind,
        text: words,
        now: now,
        id: s.newId(),
        day: kind == 'schedule' && tomorrow ? nextDay(today) : null,
        time: kind == 'schedule' ? time : null,
        amount: paise,
        category: kind == 'spend' ? category : null,
        necessary: kind == 'spend' ? necessary : null,
        overReason: kind == 'spend' && warnings.isNotEmpty ? reason.text : null,
        priority: kind == 'task' && priority != 'none' ? priority : null,
        due: kind == 'task' ? due : null,
        label: kind == 'task' ? label : null,
        personId: kind == 'spend' || kind == 'received' ? personId : null,
        notes: kind == 'spend' || kind == 'received' ? comment.text : null,
      );
      setState(() => busy = true);
      await s.save(e);
      doneFeel();
      if (!mounted) return;
      final saved = switch (kind) {
        'spend' => 'Spend saved: ${rupees(paise!)}',
        'received' => 'Saved: got ${rupees(paise!)}',
        'schedule' => 'Scheduled ${tomorrow ? 'tomorrow' : 'today'} at $time',
        'task' => 'Task added',
        _ => 'Note saved',
      };
      final messenger = ScaffoldMessenger.maybeOf(context);
      Navigator.of(context).pop();
      messenger?.showSnackBar(SnackBar(content: Text(saved)));
    } on ArgumentError catch (e) {
      setState(() {
        error = '${e.message}';
        busy = false;
      });
    }
  }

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
              setState(() {
                warnings = [];
                error = '';
              });
            },
          ),
      ]);

  Widget _label(String t) => Padding(
        padding: const EdgeInsets.only(top: 14, bottom: 6),
        child: Text(t, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Pal.of(context).muted)),
      );

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final s = widget.state;
    final now = s.clock();
    final person = _person;
    final pc = personColour(context, person?.colour);
    return Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text('Add', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: p.text)),
          const SizedBox(height: 10),
          TextField(
            controller: text,
            autofocus: true,
            minLines: 1,
            maxLines: 4,
            maxLength: maxText,
            textCapitalization: TextCapitalization.sentences,
            spellCheckConfiguration: spellCheck,
            style: const TextStyle(fontSize: 17),
            onChanged: _guess,
            decoration: InputDecoration(
              hintText: 'Type anything… 250 chai · 6pm gym · call bank',
              counterText: '',
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: p.blue, width: 2)),
              focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: p.blue, width: 2)),
            ),
          ),
          _label('IT IS A'),
          _chips([for (final k in [...kinds, 'received']) (k, '${_kindIcon[k]} ${kindLabel[k]}')], kind, (v) {
            kind = v;
            kindChosen = true;
          }),
          if (text.text.isEmpty && widget.kind == null && !kindChosen) ...[
            _label('OR ADD'),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final (label, open) in <(String, void Function(BuildContext, AppState))>[
                ('☺ Person', addPerson),
                ('§ Decision', newDecision),
                ('⧗ Pending', (c, s) => openSheet(c, PendingForm(state: s))),
                ('♥ Health', (c, s) => openPage(c, s, (x) => orPrivate(x, 'Health', HealthPage(state: x)))),
              ])
                QuickButton(label, onPressed: () {
                  final nav = Navigator.of(context)..pop();
                  open(nav.context, widget.state);
                }),
            ]),
          ],
          if (kind == 'received') ...[
            _label('WHAT WAS IT?'),
            _chips([for (final i in incomes) (i, i)], text.text.trim(), (v) => text.text = v),
          ],
          if (kind == 'spend' || kind == 'received') ...[
            const SizedBox(height: 12),
            Field(amount, 'Amount (₹)', number: true),
            const SizedBox(height: 10),
            Field(comment, 'Comment (optional)'),
            if (showPeople) _label(kind == 'spend' ? 'GIVEN TO (OPTIONAL)' : 'FROM WHOM (OPTIONAL)'),
            if (showPeople) Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(alignment: Alignment.centerLeft, side: BorderSide(color: person == null ? p.line : pc.fg)),
                  icon: person == null ? const Icon(Icons.person_add_alt) : PersonDot(person, size: 28),
                  label: Text(person == null ? 'Pick a person' : '${person.name}${person.colour == null ? '' : ' · ${personColours[person.colour]!.label}'}', style: TextStyle(color: person == null ? p.muted : pc.fg, fontWeight: FontWeight.w700)),
                  onPressed: () async {
                    final v = await pickOne<String>(context,
                        title: 'Who?',
                        current: personId,
                        options: [('', 'Nobody', const Icon(Icons.block)), for (final x in s.people) (x.id, x.name, PersonDot(x, size: 28))]);
                    if (v != null) {
                      setState(() {
                        personId = v.isEmpty ? null : v;
                        personChosen = true;
                        warnings = [];
                      });
                    }
                  },
                ),
              ),
            ]),
            if (person != null && kind == 'spend') ...[
              const SizedBox(height: 6),
              Builder(builder: (context) {
                final m = personMoney(s.latest, person.id, monthOf(now));
                final lim = person.monthlyLimit;
                return Text(
                  lim == null ? 'Given this month: ${rupees(m.monthGave)}' : 'Given this month: ${rupees(m.monthGave)} of ${rupees(lim)}',
                  style: TextStyle(fontSize: 14, color: p.muted),
                );
              }),
            ],
          ],
          if (kind == 'spend') ...[
            _label('WHAT FOR'),
            _chips([for (final c in categories) (c, '${categoryIcon[c]} ${categoryLabel[c]}')], category, (v) {
              category = v;
              catChosen = true;
            }),
            _label('WAS IT NEEDED?'),
            _chips([(true, 'Needed'), (false, 'Not needed')], necessary, (v) => necessary = v),
          ],
          if (kind == 'schedule') ...[
            _label('WHEN'),
            _chips([(false, 'Today'), (true, 'Tomorrow')], tomorrow, (v) {
              tomorrow = v;
              dayChosen = true;
            }),
            const SizedBox(height: 8),
            _chips(
              [
                for (final t in ['09:00', '13:00', '18:00', '21:00']) (t, t),
                ('pick', time != null && !['09:00', '13:00', '18:00', '21:00'].contains(time) ? 'At $time' : 'Pick…'),
              ],
              time != null && !['09:00', '13:00', '18:00', '21:00'].contains(time) ? 'pick' : (time ?? ''),
              (v) async {
                if (v != 'pick') {
                  time = v;
                  return;
                }
                final t = await showTimePicker(context: context, initialTime: TimeOfDay.now());
                if (t != null) setState(() => time = '${two(t.hour)}:${two(t.minute)}');
              },
            ),
          ],
          if (kind == 'task') ...[
            _label('PRIORITY'),
            _chips([for (final x in priorities) (x, priorityLabel[x]!)], priority, (v) => priority = v),
            _label('DUE'),
            _chips([(null, 'No day'), (localDay(now), 'Today'), (nextDay(localDay(now)), 'Tomorrow')], due, (v) => due = v),
            _label('LABEL'),
            _chips([(null, 'None'), for (final l in widget.state.labels.names) (l, l)], label, (v) => label = v),
          ],
          _label('AREA'),
          _chips([for (final a in areas) (a, areaLabel[a]!)], area, (v) => area = v),
          if (warnings.isNotEmpty) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: p.redSoft, borderRadius: BorderRadius.circular(14)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                for (final w in warnings) Text('⚠ $w', style: TextStyle(color: p.red, fontWeight: FontWeight.w700, fontSize: 15)),
              ]),
            ),
            const SizedBox(height: 8),
            Field(reason, 'Why is it worth it?', lines: 2),
          ],
          ErrorText(error),
          const SizedBox(height: 14),
          FilledButton(onPressed: busy ? null : _save, child: Text(busy ? 'Saving…' : 'Save')),
        ]),
      ),
    );
  }
}
