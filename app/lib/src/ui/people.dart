// People (owner 2026-12-16): each person has a colour (red Harmful, orange Careful, green Good,
// blue Priority), a monthly limit on what you give them, and a full history of money given and
// got. Quick buttons log a call, a message or a meeting.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../model.dart';
import 'add.dart';
import 'common.dart';
import 'home.dart';
import 'money.dart';
import 'search.dart';
import 'theme.dart';

class PeoplePage extends StatefulWidget {
  const PeoplePage({super.key, required this.state});
  final AppState state;
  @override
  State<PeoplePage> createState() => _PeoplePageState();
}

class _PeoplePageState extends State<PeoplePage> {
  String filter = 'all';

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final now = s.clock();
    final all = s.people;
    final shown = all.where((x) => filter == 'all' || x.colour == filter).toList();
    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
      children: [
        PageTitle('People', kicker: '${all.length} people', trailing: QuickButton('＋ Person', strong: true, onPressed: () => addPerson(context, s))),
        SearchField(state: s, tab: 'people'),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final (v, l) in [('all', 'All'), for (final c in personColours.keys) (c, personColours[c]!.label)])
            ChoiceChip(
              showCheckmark: false,
              avatar: v == 'all' ? null : CircleAvatar(radius: 7, backgroundColor: personColour(context, v).fg),
              label: Text('$l ${v == 'all' ? all.length : all.where((x) => x.colour == v).length}'),
              selected: filter == v,
              onSelected: (_) {
                tapFeel();
                setState(() => filter = v);
              },
            ),
        ]),
        const SizedBox(height: 12),
        if (shown.isEmpty)
          Panel(children: [Text(all.isEmpty ? 'No people yet. Add the people who matter, and the ones to be careful with.' : 'Nobody with this colour.', style: TextStyle(color: p.muted, fontSize: 15))]),
        for (final x in shown) _PersonCard(state: s, person: x, now: now),
      ],
    );
  }
}

class _PersonCard extends StatelessWidget {
  const _PersonCard({required this.state, required this.person, required this.now});
  final AppState state;
  final Person person;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final c = personColour(context, person.colour);
    final m = personMoney(state.latest, person.id, monthOf(now));
    final since = daysSince(person, state.contacts, now);
    final due = dueForContact(person, state.contacts, now);
    final lim = person.monthlyLimit;
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(radius), side: person.colour == null ? BorderSide.none : BorderSide(color: c.fg.withValues(alpha: .5), width: 1.5)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => openPage(context, state, (s) => PersonPage(state: s, personId: person.id)),
            child: Row(children: [
              PersonDot(person),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(person.name, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: p.text)),
                  Text(
                    [if (person.relation.isNotEmpty) person.relation, since == null ? 'no contact yet' : (since == 0 ? 'in touch today' : '$since days since contact')].join(' · '),
                    style: TextStyle(fontSize: 14, color: due ? p.red : p.muted, fontWeight: due ? FontWeight.w700 : FontWeight.w400),
                  ),
                ]),
              ),
              if (person.colour != null) Tag(personColours[person.colour]!.label, color: c.fg, bg: c.bg),
            ]),
          ),
          const SizedBox(height: 8),
          Text(
            lim == null ? 'Given this month ${rupees(m.monthGave)} · no limit' : 'Given this month ${rupees(m.monthGave)} of ${rupees(lim)}',
            style: TextStyle(fontSize: 14, color: lim != null && m.monthGave > lim ? p.red : p.muted, fontWeight: FontWeight.w600),
          ),
          if (lim != null && lim > 0) ...[const SizedBox(height: 6), Bar(m.monthGave / lim, bad: m.monthGave > lim)],
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final (how, l) in [('call', '📞 Called'), ('message', '💬 Texted'), ('met', '🤝 Met')])
              QuickButton(l, onPressed: () => logContact(context, state, person, how)),
            QuickButton('₹ History ›', onPressed: () => openPage(context, state, (s) => PersonPage(state: s, personId: person.id))),
          ]),
        ]),
      ),
    );
  }
}

/// Logs a contact for today (helping someone a binding decision is about asks why first).
Future<void> logContact(BuildContext context, AppState s, Person person, String how, {String note = ''}) async {
  final now = s.clock();
  final against = conflicts(person.id, how, s.decisions, now);
  String? reason;
  if (against.isNotEmpty) {
    reason = await _askWhy(context, 'This goes against a binding decision: “${against.first.title}”. Why help anyway?');
    if (reason == null || reason.trim().isEmpty) return;
  }
  final c = Contact.fresh(personId: person.id, day: localDay(now), how: how, note: note, now: now, id: s.newId(), againstDecision: against.firstOrNull?.id, reason: reason);
  await s.save(c);
  doneFeel();
  if (context.mounted) toast(context, '${howLabel[how]} ${person.name} logged');
}

Future<String?> _askWhy(BuildContext context, String question) {
  final t = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Why?'),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(question, style: const TextStyle(fontSize: 15)),
        const SizedBox(height: 10),
        Field(t, 'The reason', lines: 2, autofocus: true),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(t.text), child: const Text('Save')),
      ],
    ),
  );
}

Future<void> addPerson(BuildContext context, AppState s) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _PersonSheet(state: s),
    );

class _PersonSheet extends StatefulWidget {
  const _PersonSheet({required this.state});
  final AppState state;
  @override
  State<_PersonSheet> createState() => _PersonSheetState();
}

class _PersonSheetState extends State<_PersonSheet> {
  final name = TextEditingController();
  final relation = TextEditingController();
  int? every = 14;
  String? colour;
  String error = '';

  Future<void> _save() async {
    final s = widget.state;
    try {
      var x = Person.fresh(name: name.text, relation: relation.text, now: s.clock(), id: s.newId(), keepInTouchDays: every);
      await s.save(x);
      if (colour != null) {
        x = x.update(s.clock(), colour: colour);
        await s.save(x);
      }
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } on ArgumentError catch (e) {
      setState(() => error = '${e.message}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(18, 0, 18, 18 + MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          Text('Add a person', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: p.text)),
          const SizedBox(height: 12),
          Field(name, 'Name', autofocus: true),
          const SizedBox(height: 10),
          Field(relation, 'Who they are (friend, uncle, client…)'),
          const SizedBox(height: 12),
          Text('KEEP IN TOUCH', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.muted)),
          const SizedBox(height: 6),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final (v, l) in [(7, 'Every week'), (14, 'Every 2 weeks'), (30, 'Every month'), (null, 'No reminder')])
              ChoiceChip(showCheckmark: false, label: Text(l), selected: every == v, onSelected: (_) => setState(() => every = v)),
          ]),
          const SizedBox(height: 12),
          Text('COLOUR', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.muted)),
          const SizedBox(height: 6),
          Wrap(spacing: 8, runSpacing: 8, children: [
            ChoiceChip(showCheckmark: false, label: const Text('None'), selected: colour == null, onSelected: (_) => setState(() => colour = null)),
            for (final c in personColours.keys)
              ChoiceChip(
                showCheckmark: false,
                avatar: CircleAvatar(radius: 7, backgroundColor: personColour(context, c).fg),
                label: Text(personColours[c]!.label),
                selected: colour == c,
                onSelected: (_) => setState(() => colour = c),
              ),
          ]),
          ErrorText(error),
          const SizedBox(height: 14),
          FilledButton(onPressed: _save, child: const Text('Add person')),
        ]),
      ),
    );
  }
}

class PersonPage extends StatefulWidget {
  const PersonPage({super.key, required this.state, required this.personId});
  final AppState state;
  final String personId;
  @override
  State<PersonPage> createState() => _PersonPageState();
}

class _PersonPageState extends State<PersonPage> {
  String show = 'all';

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final p = Pal.of(context);
    final person = s.people.where((x) => x.id == widget.personId).firstOrNull;
    if (person == null) return const SubPage(title: 'Person', children: [Text('Not found.')]);
    final now = s.clock();
    final today = localDay(now);
    final c = personColour(context, person.colour);
    final m = personMoney(s.latest, person.id, monthOf(now));
    final history = personHistory(s.latest, person.id).where((e) => show == 'all' || (show == 'gave' ? e.kind == 'spend' : e.kind == 'received')).toList();
    final byMonth = <String, List<Entry>>{};
    for (final e in history) {
      byMonth.putIfAbsent(e.day.substring(0, 7), () => []).add(e);
    }
    final contacts = s.contacts.where((x) => x.personId == person.id).toList()..sort((a, b) => b.day.compareTo(a.day));
    final lim = person.monthlyLimit;

    Widget stat(String label, String value, {Color? colour}) => Expanded(
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: p.soft, borderRadius: BorderRadius.circular(16)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: TextStyle(fontSize: 14, color: p.muted)),
              Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: colour ?? p.text)),
            ]),
          ),
        );

    return SubPage(
      title: person.name,
      kicker: person.relation.isEmpty ? 'Person' : person.relation,
      children: [
        Panel(children: [
          Row(children: [
            PersonDot(person, size: 56),
            const SizedBox(width: 12),
            Expanded(
              child: Text(person.colour == null ? 'No colour yet' : '${personColours[person.colour]!.label}: ${personColours[person.colour]!.hint}',
                  style: TextStyle(fontSize: 15, color: person.colour == null ? p.muted : c.fg, fontWeight: FontWeight.w700)),
            ),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            stat('Gave this month', rupees(m.monthGave), colour: lim != null && m.monthGave > lim ? p.red : null),
            const SizedBox(width: 8),
            stat('Got this month', rupees(m.monthGot)),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            stat('Gave in all', rupees(m.gave)),
            const SizedBox(width: 8),
            stat('Got in all', rupees(m.got)),
          ]),
        ]),
        Panel(children: [
          const PanelHead('Colour', sub: 'How this person is for you'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final k in personColours.keys)
              ChoiceChip(
                showCheckmark: false,
                avatar: CircleAvatar(radius: 7, backgroundColor: personColour(context, k).fg),
                label: Text(personColours[k]!.label),
                selected: person.colour == k,
                onSelected: (_) async {
                  tapFeel();
                  final before = person;
                  await s.save(person.update(s.clock(), colour: k));
                  if (context.mounted) {
                    toast(context, '${person.name}: ${personColours[k]!.label}', undo: () {
                      final cur = s.people.firstWhere((x) => x.id == person.id);
                      s.save(before.colour == null ? cur.update(s.clock(), clearColour: true) : cur.update(s.clock(), colour: before.colour));
                    });
                  }
                },
              ),
            if (person.colour != null)
              ChoiceChip(showCheckmark: false, label: const Text('Clear'), selected: false, onSelected: (_) => s.save(person.update(s.clock(), clearColour: true))),
          ]),
        ]),
        Panel(children: [
          PanelHead('Monthly limit', sub: lim == null ? 'No limit set' : (lim == 0 ? 'Give nothing' : 'At most ${rupees(lim)} a month'), trailing: QuickButton(lim == null ? 'Set' : 'Change', onPressed: () {
            showModalBottomSheet<void>(
              context: context,
              isScrollControlled: true,
              useSafeArea: true,
              builder: (_) => AmountSheet(
                title: 'Most to give ${person.name} in a month',
                note: '0 means give nothing. Going over asks you why.',
                current: lim,
                allowZero: true,
                save: (v) => s.save(person.update(s.clock(), monthlyLimit: v)),
              ),
            );
          })),
          if (lim != null)
            Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => s.save(person.update(s.clock(), clearLimit: true)), child: const Text('Remove the limit'))),
        ]),
        Panel(children: [
          PanelHead('Money', sub: 'Every rupee given and got'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            QuickButton('− I gave', strong: true, onPressed: () => openAdd(context, s, kind: 'spend', personId: person.id, area: 'personal')),
            QuickButton('＋ I got', onPressed: () => openAdd(context, s, kind: 'received', personId: person.id, area: 'personal')),
          ]),
          const SizedBox(height: 10),
          Wrap(spacing: 8, children: [
            for (final (v, l) in [('all', 'All'), ('gave', 'Gave'), ('got', 'Got')])
              ChoiceChip(showCheckmark: false, label: Text(l), selected: show == v, onSelected: (_) => setState(() => show = v)),
          ]),
          if (history.isEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text('No money yet.', style: TextStyle(color: p.muted, fontSize: 15))),
          for (final month in byMonth.keys) ...[
            Padding(
              padding: const EdgeInsets.only(top: 14, bottom: 2),
              child: Text(monthWords(month), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.muted)),
            ),
            for (final e in byMonth[month]!)
              Line(
                lead: e.kind == 'spend' ? Disc('−', bg: p.redSoft, fg: p.red) : Disc('＋', bg: p.greenSoft, fg: p.green),
                title: '${e.kind == 'spend' ? 'Gave' : 'Got'} ${rupees(e.amount ?? 0)}',
                sub: [dayWords(e.day, today), if (e.text.isNotEmpty) e.text, if (e.overReason != null) 'over the limit: ${e.overReason}'].join(' · '),
                divider: e != byMonth[month]!.last,
              ),
          ],
        ]),
        Panel(children: [
          PanelHead('Contact history (${contacts.length})'),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final (how, l) in [('call', '📞 Called'), ('message', '💬 Texted'), ('met', '🤝 Met'), ('helped', '🙌 Helped')])
              QuickButton(l, onPressed: () => logContact(context, s, person, how)),
          ]),
          for (final x in contacts.take(30))
            Line(title: howLabel[x.how]!, sub: [dayWords(x.day, today), if (x.note.isNotEmpty) x.note, if (x.reason != null) 'against a decision: ${x.reason}'].join(' · '), divider: x != contacts.take(30).last),
        ]),
        _Notes(state: s, person: person),
      ],
    );
  }
}

class _Notes extends StatefulWidget {
  const _Notes({required this.state, required this.person});
  final AppState state;
  final Person person;
  @override
  State<_Notes> createState() => _NotesState();
}

class _NotesState extends State<_Notes> {
  late final notes = TextEditingController(text: widget.person.notes);
  @override
  Widget build(BuildContext context) => Panel(children: [
        const PanelHead('Notes', sub: 'Only you can read these'),
        Field(notes, 'Notes', lines: 3),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerRight,
          child: QuickButton('Save notes', onPressed: () async {
            await widget.state.save(widget.person.update(widget.state.clock(), notes: notes.text));
            if (context.mounted) toast(context, 'Notes saved');
          }),
        ),
      ]);
}
