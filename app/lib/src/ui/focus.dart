// One task, one clock (owner 2026-12-17, D7).

import 'dart:async';

import 'package:material_ui/material_ui.dart' hide Focus;

import '../app_state.dart';
import '../board.dart';
import '../focus.dart';
import '../tasks.dart';
import 'common.dart';
import 'theme.dart';

class FocusPanel extends StatefulWidget {
  const FocusPanel({super.key, required this.state, required this.tasks});
  final AppState state;

  /// Today's tasks that are still open.
  final List<Entry> tasks;
  @override
  State<FocusPanel> createState() => _FocusPanelState();
}

class _FocusPanelState extends State<FocusPanel> {
  Timer? _tick;
  int minutes = 25;
  String taskId = '';

  @override
  void initState() {
    super.initState();
    _run();
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  void _run() {
    _tick?.cancel();
    final s = widget.state;
    if (s.focus == null || secondsLeft(s.focus!, s.clock()) == 0) return;
    _tick = Timer.periodic(const Duration(seconds: 1), (t) {
      if (s.focus == null || secondsLeft(s.focus!, s.clock()) == 0) t.cancel();
      if (mounted) setState(() {});
    });
  }

  Future<void> _set(Focus? f) async {
    tapFeel();
    await widget.state.setFocus(f);
    if (mounted) setState(_run);
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context), f = s.focus;
    final on = widget.tasks.where((e) => e.id == taskId).firstOrNull;
    if (f == null) {
      return Panel(children: [
        const PanelHead('Focus', sub: 'One task, one clock'),
        Line(
          lead: const Icon(Icons.adjust),
          title: on?.text ?? 'One thing, any',
          trailing: const Icon(Icons.expand_more),
          onTap: () async {
            final v = await pickOne<String>(context, title: 'Focus on', current: taskId, options: [('', 'One thing, any', null), for (final e in widget.tasks) (e.id, e.text, null)]);
            if (v != null && mounted) setState(() => taskId = v);
          },
          divider: false,
        ),
        chipRow([for (final m in focusMinutes) (m, '$m min')], minutes, (v) => setState(() => minutes = v)),
        const SizedBox(height: 10),
        FilledButton(onPressed: () => _set((taskId: on?.id ?? '', start: s.clock(), minutes: minutes)), child: const Text('Start')),
      ]);
    }
    final left = secondsLeft(f, s.clock());
    final task = s.latest.where((e) => e.id == f.taskId).firstOrNull;
    return Panel(children: [
      Row(children: [
        SizedBox(
          width: 84,
          height: 84,
          child: ExcludeSemantics(child: CircularProgressIndicator(value: left / (f.minutes * 60), strokeWidth: 8, backgroundColor: p.line, color: p.blue, strokeCap: StrokeCap.round)),
        ),
        const SizedBox(width: 16),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(clockWords(left), style: TextStyle(fontSize: 32, fontWeight: FontWeight.w800, color: p.text)),
            Text(task?.text ?? 'One thing', style: TextStyle(fontSize: 16, color: p.text)),
            if (left == 0) Text('Time is up.', style: TextStyle(fontSize: 15, color: p.muted)),
          ]),
        ),
      ]),
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 8, children: [
        if (left == 0) QuickButton('5 more', onPressed: () => _set((taskId: f.taskId, start: s.clock(), minutes: 5))),
        if (task != null && taskStatus(task) != 'done')
          QuickButton('Task done', strong: left == 0, onPressed: () async {
            await s.save(updateTask(task, s.clock(), status: 'done'));
            await _set(null);
          }),
        QuickButton(left == 0 ? 'Close' : 'Stop', onPressed: () => _set(null)),
      ]),
    ]);
  }
}
