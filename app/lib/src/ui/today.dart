// Today on the phone: money left, the schedule, and the day's items by area; "Add" writes a
// note, task, schedule item or spend (plan Day 9: today's view and quick capture).

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import 'theme.dart';

const _weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const _months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

class TodayScreen extends StatelessWidget {
  const TodayScreen({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final now = state.clock();
    final day = localDay(now);
    final money = moneyLeft(state.entries, monthOf(now));
    final schedule = scheduleFor(state.entries, day);
    final cols = columns(state.entries, day);
    return Scaffold(
      appBar: AppBar(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Today', style: TextStyle(fontWeight: FontWeight.w800)),
          Text('${_weekdays[now.weekday - 1]}, ${now.day} ${_months[now.month - 1]}', style: const TextStyle(fontSize: 14, color: soft)),
        ]),
        actions: [
          _SyncChip(state: state),
          IconButton(tooltip: 'Lock', icon: const Icon(Icons.lock_outline), onPressed: state.lock),
          const SizedBox(width: 4),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => showModalBottomSheet<void>(
          context: context,
          isScrollControlled: true,
          useSafeArea: true,
          showDragHandle: true,
          builder: (_) => AddSheet(state: state),
        ),
        icon: const Icon(Icons.add),
        label: const Text('Add'),
      ),
      body: RefreshIndicator(
        onRefresh: state.syncNow,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
          children: [
            if (state.sync == SyncState.failed)
              Card(
                color: const Color(0xFFFBE9E7),
                child: Padding(padding: const EdgeInsets.all(14), child: Text(state.syncError, style: const TextStyle(color: danger))),
              ),
            Card(
              color: primary,
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Money left this month', style: TextStyle(color: Colors.white70, fontSize: 15)),
                  const SizedBox(height: 4),
                  Text(
                    money.left == null ? formatRupees(-money.spent).replaceFirst('−', '') : formatRupees(money.left!),
                    style: const TextStyle(color: Colors.white, fontSize: 32, fontWeight: FontWeight.w800),
                  ),
                  Text(
                    money.budget == null ? 'spent so far · set a budget on the website' : 'of ${formatRupees(money.budget!)} · spent ${formatRupees(money.spent)}',
                    style: const TextStyle(color: Colors.white70),
                  ),
                ]),
              ),
            ),
            _Section(
              title: 'Schedule',
              empty: 'Nothing scheduled today.',
              children: [
                for (final e in schedule)
                  ListTile(
                    leading: Text(e.time ?? '', style: const TextStyle(fontWeight: FontWeight.w800, color: primary, fontSize: 16)),
                    title: Text(e.text),
                    subtitle: Text(areaLabel[e.area]!),
                  ),
              ],
            ),
            for (final a in areas)
              _Section(
                title: areaLabel[a]!,
                empty: 'Nothing yet.',
                children: [
                  for (final e in cols[a]!)
                    ListTile(
                      leading: Icon(_icon(e.kind), color: soft),
                      title: Text(e.kind == 'spend' ? '${formatRupees(e.amount ?? 0)} · ${categoryLabel[e.category] ?? 'Other'}' : e.text),
                      subtitle: Text(e.kind == 'spend' && e.text.isNotEmpty ? '${kindLabel[e.kind]} · ${e.text}' : kindLabel[e.kind]!),
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  static IconData _icon(String kind) => switch (kind) {
        'task' => Icons.check_box_outline_blank,
        'spend' => Icons.currency_rupee,
        _ => Icons.notes,
      };
}

class _SyncChip extends StatelessWidget {
  const _SyncChip({required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) {
    final (label, color) = switch (state.sync) {
      SyncState.syncing => ('Syncing…', soft),
      SyncState.failed => ('Not synced', danger),
      SyncState.idle => ('Synced', good),
      SyncState.off => ('Not linked', soft),
    };
    return TextButton(onPressed: state.syncNow, child: Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w700)));
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.empty, required this.children});
  final String title;
  final String empty;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
              child: Semantics(header: true, child: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: ink))),
            ),
            if (children.isEmpty) Padding(padding: const EdgeInsets.fromLTRB(16, 6, 16, 8), child: Text(empty, style: const TextStyle(color: soft))),
            ...children,
          ]),
        ),
      );
}

class AddSheet extends StatefulWidget {
  const AddSheet({super.key, required this.state});
  final AppState state;
  @override
  State<AddSheet> createState() => _AddSheetState();
}

class _AddSheetState extends State<AddSheet> {
  String kind = 'note';
  String area = 'both';
  String category = 'food';
  TimeOfDay? time;
  bool? necessary;
  final text = TextEditingController();
  final amount = TextEditingController();
  final reason = TextEditingController();
  List<String> breaks = [];
  String error = '';
  bool busy = false;

  Future<void> _save() async {
    final s = widget.state;
    final now = s.clock();
    setState(() => error = '');
    int? paise;
    if (kind == 'spend') {
      paise = parseRupees(amount.text);
      if (paise == null || paise == 0) return setState(() => error = 'Write the amount, like 250 or 1,200.50.');
      final over = overLimits(s.entries, s.limits, monthOf(now), category, paise);
      if (over.isNotEmpty && reason.text.trim().isEmpty) {
        return setState(() {
          breaks = over;
          error = 'This spend breaks a limit. Write why, then save.';
        });
      }
    }
    try {
      final e = newEntry(
        area: area,
        kind: kind,
        text: text.text,
        now: now,
        id: s.newId(),
        time: time == null ? null : '${two(time!.hour)}:${two(time!.minute)}',
        amount: paise,
        category: kind == 'spend' ? category : null,
        necessary: kind == 'spend' ? necessary : null,
        overReason: kind == 'spend' && breaks.isNotEmpty ? reason.text : null,
      );
      setState(() => busy = true);
      await s.add(e);
      if (mounted) Navigator.of(context).pop();
    } on ArgumentError catch (e) {
      setState(() {
        error = '${e.message}';
        busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            const Text('Add to today', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: ink)),
            const SizedBox(height: 12),
            SegmentedButton<String>(
              segments: [for (final k in kinds) ButtonSegment(value: k, label: Text(kindLabel[k]!))],
              selected: {kind},
              showSelectedIcon: false,
              onSelectionChanged: (v) => setState(() {
                kind = v.first;
                breaks = [];
                error = '';
              }),
            ),
            const SizedBox(height: 12),
            Wrap(spacing: 8, children: [
              for (final a in areas)
                ChoiceChip(label: Text(areaLabel[a]!), selected: area == a, onSelected: (_) => setState(() => area = a)),
            ]),
            const SizedBox(height: 12),
            if (kind == 'spend') ...[
              TextField(
                controller: amount,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'Amount (₹)'),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: category,
                decoration: const InputDecoration(labelText: 'What for'),
                items: [for (final c in categories) DropdownMenuItem(value: c, child: Text(categoryLabel[c]!))],
                onChanged: (v) => setState(() => category = v ?? 'other'),
              ),
              const SizedBox(height: 8),
              Wrap(spacing: 8, children: [
                ChoiceChip(label: const Text('Necessary'), selected: necessary == true, onSelected: (_) => setState(() => necessary = true)),
                ChoiceChip(label: const Text('Not necessary'), selected: necessary == false, onSelected: (_) => setState(() => necessary = false)),
              ]),
              const SizedBox(height: 12),
            ],
            if (kind == 'schedule') ...[
              OutlinedButton.icon(
                icon: const Icon(Icons.schedule),
                label: Text(time == null ? 'Pick a time' : 'At ${two(time!.hour)}:${two(time!.minute)}'),
                onPressed: () async {
                  final t = await showTimePicker(context: context, initialTime: TimeOfDay.now());
                  if (t != null) setState(() => time = t);
                },
              ),
              const SizedBox(height: 12),
            ],
            TextField(
              controller: text,
              minLines: 2,
              maxLines: 6,
              maxLength: maxText,
              textCapitalization: TextCapitalization.sentences,
              spellCheckConfiguration: spellCheck,
              decoration: InputDecoration(labelText: kind == 'spend' ? 'Note (optional)' : 'What is it?'),
            ),
            if (breaks.isNotEmpty) ...[
              for (final b in breaks) Text(b, style: const TextStyle(color: danger, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              TextField(
                controller: reason,
                minLines: 2,
                maxLines: 4,
                spellCheckConfiguration: spellCheck,
                decoration: const InputDecoration(labelText: 'Why is it worth it?'),
              ),
              const SizedBox(height: 8),
            ],
            if (error.isNotEmpty) Semantics(liveRegion: true, child: Text(error, style: const TextStyle(color: danger, fontSize: 15))),
            const SizedBox(height: 10),
            FilledButton(onPressed: busy ? null : _save, child: Text(busy ? 'Saving…' : 'Save')),
          ]),
        ),
      );
}
