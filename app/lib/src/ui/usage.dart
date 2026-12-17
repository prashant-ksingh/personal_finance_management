// Screen time: today live, the last 7 days, the most used apps and limits. Off until the owner
// turns it on here or in Profile; the reason is given first, and Android asks on its own screen.

import 'package:material_ui/material_ui.dart';

import '../app_state.dart';
import '../board.dart';
import '../phone_health.dart';
import '../usage.dart';
import 'chart.dart';
import 'common.dart';
import 'home.dart';
import 'search.dart';
import 'theme.dart';

const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
DateTime _at(String day) => DateTime.parse('${day}T12:00:00');

/// Says what will be read and why, then opens Android's own screen for it.
Future<void> turnOnScreenTime(BuildContext context, AppState s) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Count screen time'),
      content: const SingleChildScrollView(
        child: Text(
          'So you can see where your time goes and set limits.\n\n'
          'PRFC will read how long each app was open and how often you unlocked the phone: the last 7 days, and each day from now on. It cannot see what you do inside an app.\n\n'
          'Each finished day is sealed on this phone before it is synced. Android now opens its own screen: pick PRFC and allow it.',
          style: TextStyle(fontSize: 15),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Not now')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
      ],
    ),
  );
  if (ok != true || !context.mounted) return;
  await keepIt(context, () async {
    await s.setScreenTime(true);
    if (!s.usageAllowed) await s.meter?.openUsageSettings();
  });
}

/// One kind at a time: says why, then Health Connect asks on its own screen.
Future<void> turnOnHealth(BuildContext context, AppState s, String kind) async {
  final name = healthReadLabel[kind]!;
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text('Read ${name.toLowerCase()}'),
      content: SingleChildScrollView(
        child: Text(
          '${healthReadWhy[kind]}\n\nPRFC only reads, for the last 7 days and each day from now on, and never writes. Each finished day is sealed on this phone before it is synced. Health Connect now asks you itself.',
          style: const TextStyle(fontSize: 15),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Not now')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
      ],
    ),
  );
  if (ok != true || !context.mounted) return;
  await keepIt(context, () async {
    final m = s.meter!;
    switch (await m.healthState()) {
      case 'ready':
        if (!(await m.askHealth(kind)).contains(kind)) throw StateError('Health Connect did not allow ${name.toLowerCase()}. Nothing is read.');
        await s.setHealthRead(kind, true);
      case 'install':
        if (!await m.installHealth()) throw StateError('Install or update “Health Connect” from the Play Store, then try again.');
      default:
        throw StateError('This phone has no Health Connect. Type the numbers in Health instead.');
    }
  });
}

/// How one kind stands, in words, for Profile.
String healthWords(AppState s, String kind) => !s.healthOn.contains(kind) ? 'Off' : (s.healthGranted.contains(kind) ? 'On · from Health Connect' : 'Health Connect does not allow it now');

Future<void> openHealthSettings(BuildContext context, AppState s) async {
  var ok = false;
  try {
    ok = await s.meter!.openHealthSettings();
  } catch (_) {
    ok = false;
  }
  if (!ok && context.mounted) toast(context, 'Health Connect could not be opened on this phone.');
}

Future<void> openUsageSettings(BuildContext context, AppState s) async {
  try {
    await s.meter!.openUsageSettings();
  } catch (_) {
    if (context.mounted) toast(context, "Open Android's settings and search for “Usage access”.");
  }
}

/// How it stands, in words, for Profile.
String screenTimeWords(AppState s) => !s.screenTimeOn ? 'Off' : (s.usageAllowed ? 'On · how long each app is open' : 'Waiting for “Usage access” in Android\'s settings');

class ScreenTimePage extends StatelessWidget {
  const ScreenTimePage({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final s = state, p = Pal.of(context), today = localDay(s.clock());
    final days = s.usage, week = usageWeek(days, today), now = s.usageToday;
    final most = week.days.fold<int>(1, (m, d) => (d.minutes ?? 0) > m ? d.minutes! : m);
    final apps = week.apps.take(8).toList();
    return SubPage(
      title: 'Screen time',
      kicker: 'Health',
      search: SearchField(state: s, tab: 'health'),
      children: [
        if (!s.screenTimeOn)
          Panel(children: [
            const PanelHead('Where does the time go?'),
            Text('See how long each app is open and set limits. Nothing is read until you turn it on.', style: TextStyle(fontSize: 15, color: p.text)),
            const SizedBox(height: 12),
            FilledButton(onPressed: () => turnOnScreenTime(context, s), child: const Text('Turn it on')),
          ])
        else if (!s.usageAllowed)
          Panel(children: [
            const PanelHead('One step is left'),
            Text("Android has not given “Usage access” yet. Open its settings, pick PRFC and allow it, then come back.", style: TextStyle(fontSize: 15, color: p.text)),
            const SizedBox(height: 12),
            FilledButton(onPressed: () => openUsageSettings(context, s), child: const Text("Open Android's settings")),
          ])
        else if (now != null)
          Panel(children: [
            PanelHead('Today so far', sub: now.pickups == 1 ? '1 unlock' : '${now.pickups ?? 0} unlocks'),
            Text(spent(now.minutes), style: TextStyle(fontSize: 34, fontWeight: FontWeight.w800, color: p.text)),
            for (final a in now.apps.take(3)) Line(title: a.name, trailing: Text(spent(a.minutes), style: TextStyle(fontSize: 15, color: p.muted)), divider: a != now.apps.take(3).last),
          ]),
        if (week.average != null) ...[
          Panel(children: [
            PanelHead('${spent(week.average!)} a day', sub: ['Last 7 days', if (week.change != null) changeWords(week.change)].join(' · ')),
            InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => _byDay(context, days, week),
              child: Semantics(
                button: true,
                label: 'See each day',
                child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  for (final d in week.days)
                    Expanded(
                      child: Semantics(
                        label: '${_weekdays[_at(d.day).weekday - 1]} ${d.minutes == null ? 'not counted' : spent(d.minutes!)}',
                        excludeSemantics: true,
                        child: Column(children: [
                          Text(d.minutes == null ? '–' : '${(d.minutes! / 6).round() / 10} h', maxLines: 1, style: TextStyle(fontSize: 14, color: p.text)),
                          const SizedBox(height: 4),
                          Container(
                            height: 80 * (d.minutes ?? 0) / most + 2,
                            margin: const EdgeInsets.symmetric(horizontal: 6),
                            decoration: BoxDecoration(color: p.blue, borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                          ),
                          const SizedBox(height: 4),
                          Text(_weekdays[_at(d.day).weekday - 1], style: TextStyle(fontSize: 14, color: p.muted)),
                        ]),
                      ),
                    ),
                ]),
              ),
            ),
            const SizedBox(height: 8),
            Align(alignment: Alignment.centerLeft, child: QuickButton('What was open each day?', onPressed: () => _byDay(context, days, week))),
          ]),
          if (apps.isNotEmpty)
            Panel(children: [
              const PanelHead('Most used, 7 days'),
              for (final a in apps)
                InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => _byDay(context, days, week, app: a),
                  child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [
                      Expanded(child: Text(a.name, style: TextStyle(fontSize: 16, color: p.text))),
                      const SizedBox(width: 8),
                      Text(spent(a.minutes), style: TextStyle(fontSize: 15, color: p.muted)),
                    ]),
                    const SizedBox(height: 4),
                    Bar(a.minutes / apps.first.minutes),
                  ]),
                  ),
                ),
            ]),
        ],
        Panel(children: [
          PanelHead('Limits', trailing: QuickButton('Add a limit', onPressed: () => openSheet(context, UsageLimitSheet(state: s)))),
          if (s.usageLimits.isEmpty) Text('No limits. One can be for a group of apps, or for the whole phone.', style: TextStyle(fontSize: 15, color: p.muted)),
          for (final l in s.usageLimits) _limit(context, l, now, days, today),
        ]),
      ],
    );
  }

  /// The last 7 days as a chart that answers: which apps, on which day. With [app], that one only.
  void _byDay(BuildContext context, List<UsageDay> days, UsageWeek week, {AppMinutes? app}) {
    UsageDay? on(String day) => days.where((d) => d.day == day).firstOrNull;
    int used(String day) => app == null ? (on(day)?.minutes ?? 0) : (on(day)?.apps.where((a) => a.app == app.app).firstOrNull?.minutes ?? 0);
    openSheet(
      context,
      ChartSheet(
        state: state,
        title: '${app?.name ?? 'Screen time'}, 7 days',
        bars: () => [
          for (final d in week.days)
            (key: d.day, label: _weekdays[_at(d.day).weekday - 1], text: '${int.parse(d.day.substring(8))} ${monthsShort[_at(d.day).month - 1]}: ${d.minutes == null ? 'not counted' : spent(used(d.day))}', value: used(d.day)),
        ],
        behind: (day) => [
          for (final a in (on(day)?.apps ?? const <AppMinutes>[]).where((a) => app == null || a.app == app.app).take(10)) (title: a.name, sub: 'Open that day', value: spent(a.minutes), openId: null),
        ],
      ),
    );
  }

  Widget _limit(BuildContext context, UsageLimit l, UsageDay? now, List<UsageDay> days, String today) {
    final p = Pal.of(context), d = now == null ? null : limitDay(l, now), w = limitWeek(l, days, today);
    return Semantics(
      button: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => openSheet(context, UsageLimitSheet(state: state, edit: l)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Expanded(child: Text('${l.name} · ${spent(l.minutes)} a day', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.text))),
              if (d != null && d.state != 'ok')
                Tag(d.state == 'over' ? 'Over' : 'Near', color: d.state == 'over' ? p.red : p.gold, bg: d.state == 'over' ? p.redSoft : p.goldSoft),
            ]),
            Text(l.apps.isEmpty ? 'The whole phone' : l.apps.map((a) => a.name).join(', '), style: TextStyle(fontSize: 14, color: p.muted)),
            if (d != null) ...[
              const SizedBox(height: 6),
              Bar(d.used / l.minutes, bad: d.state == 'over', near: d.state == 'near'),
              const SizedBox(height: 4),
              Text('Today: ${d.words}', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: d.state == 'over' ? p.red : p.text)),
            ],
            if (w.read > 0) Text('Over on ${w.over} of the last ${w.read} days', style: TextStyle(fontSize: 14, color: p.muted)),
          ]),
        ),
      ),
    );
  }
}

class UsageLimitSheet extends StatefulWidget {
  const UsageLimitSheet({super.key, required this.state, this.edit});
  final AppState state;
  final UsageLimit? edit;
  @override
  State<UsageLimitSheet> createState() => _UsageLimitSheetState();
}

class _UsageLimitSheetState extends State<UsageLimitSheet> {
  late final old = widget.edit;
  late final name = TextEditingController(text: old?.name ?? ''), minutes = TextEditingController(text: old == null ? '' : '${old!.minutes}');
  late final picked = {for (final a in old?.apps ?? const <AppName>[]) a.app: a.name};
  String error = '';

  Future<void> _keep(UsageLimit Function(DateTime now) make) async {
    final s = widget.state;
    try {
      await s.save(make(s.clock()));
      doneFeel();
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      if (mounted) setState(() => error = whyNot(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state, p = Pal.of(context), before = old;
    // Used lately, and whatever is already in the limit.
    final seen = <String, String>{
      for (final a in s.usageToday?.apps ?? const <AppMinutes>[]) a.app: a.name,
      for (final a in usageWeek(s.usage, localDay(s.clock())).apps) a.app: a.name,
    };
    final list = {...{for (final e in seen.entries.take(30)) e.key: e.value}, for (final a in before?.apps ?? const <AppName>[]) a.app: a.name};
    List<AppName> apps() => [for (final e in picked.entries) (app: e.key, name: e.value)];
    int? mins() => int.tryParse(minutes.text.trim());
    return SheetBody(before == null ? 'A screen-time limit' : 'Change the limit', [
      Field(name, 'Name, like Social media'),
      const SizedBox(height: 10),
      Field(minutes, 'Minutes a day', number: true),
      sheetLabel(context, 'FOR THESE APPS'),
      Text(list.isEmpty ? 'For the whole phone. Apps to pick show here once screen time is on.' : 'None ticked means the whole phone.', style: TextStyle(fontSize: 14, color: p.muted)),
      for (final e in list.entries)
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: picked.containsKey(e.key),
          title: Text(e.value, style: TextStyle(fontSize: 16, color: p.text)),
          onChanged: (v) => setState(() => v! ? picked[e.key] = e.value : picked.remove(e.key)),
        ),
      ErrorText(error),
      const SizedBox(height: 14),
      FilledButton(
        onPressed: () => _keep((now) => before == null ? UsageLimit.fresh(name: name.text, apps: apps(), minutes: mins(), now: now, id: s.newId()) : before.changed(now, name: name.text, apps: apps(), minutes: mins())),
        child: Text(before == null ? 'Set the limit' : 'Save the change'),
      ),
      if (before != null) TextButton(onPressed: () => _keep(before.takenOff), child: const Text('Take it off')),
    ]);
  }
}
