// Profile and settings, laid out like other apps (owner 2026-12-15): a cover with the avatar and
// name, then groups: Account, Security (fingerprint, lock), This phone (sync), Appearance and
// Privacy.

import 'package:material_ui/material_ui.dart';

import '../colours.dart';
import '../day_alerts.dart';
import '../app_state.dart';
import '../autolock.dart';
import '../model.dart';
import '../phone_health.dart';
import '../tasks.dart';
import 'common.dart';
import 'home.dart';
import 'private.dart';
import 'theme.dart';
import 'tour.dart';
import 'usage.dart';

class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key, required this.state});
  final AppState state;
  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  bool? finger;
  bool fingerHere = false;

  AppState get s => widget.state;

  @override
  void initState() {
    super.initState();
    _check();
  }

  Future<void> _check() async {
    final here = await s.fingerprint?.available().catchError((_) => false) ?? false;
    final on = await s.fingerprintReady();
    if (mounted) {
      setState(() {
        fingerHere = here;
        finger = on;
      });
    }
  }

  Future<void> _toggleFinger(bool on) async {
    if (!on) {
      await s.turnOffFingerprint();
      if (mounted) toast(context, 'Fingerprint turned off. Use your password.');
      return _check();
    }
    final pw = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Use fingerprint'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('Type your board password once. It stays on this phone, locked by your fingerprint. The password always works too.', style: TextStyle(fontSize: 15)),
          const SizedBox(height: 10),
          PasswordField(pw, autofocus: true),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Turn on')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await s.turnOnFingerprint(pw.text);
      doneFeel();
      if (mounted) toast(context, 'Fingerprint turned on');
    } catch (e) {
      if (mounted) toast(context, e is StateError ? e.message : 'Fingerprint could not be turned on.');
    }
    pw.clear();
    await _check();
  }

  Future<void> _editName() async {
    final t = TextEditingController(text: s.profile.name);
    final v = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Your name'),
        content: Field(t, 'Name', autofocus: true, plain: true, maxLength: 40),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(t.text), child: const Text('Save')),
        ],
      ),
    );
    if (v == null) return;
    try {
      await s.save(s.profile.update(s.clock(), name: v));
      if (mounted) toast(context, 'Name saved');
    } on ArgumentError catch (e) {
      if (mounted) toast(context, '${e.message}');
    }
  }

  Widget _group(String title, List<Widget> rows) {
    final p = Pal.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(padding: const EdgeInsets.fromLTRB(8, 14, 8, 6), child: Text(title.toUpperCase(), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: p.muted, letterSpacing: .8))),
      Card(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2), child: Column(children: rows))),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final prof = s.profile;
    final latest = s.latest;
    final open = board(latest).entries.where((e) => e.key == 'todo' || e.key == 'progress').fold<int>(0, (n, e) => n + e.value.length);
    final held = latestOf(s.reviews).where((r) => r.period == 'evening' && r.status == 'done').length;
    Widget stat(String n, String l) => Expanded(
          child: Column(children: [
            Text(n, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: p.text)),
            Text(l, style: TextStyle(fontSize: 14, color: p.muted)),
          ]),
        );
    return Scaffold(
      appBar: AppBar(toolbarHeight: 60, leading: const BackButton(), title: const Text('Profile', style: TextStyle(fontWeight: FontWeight.w800))),
      body: ListView(padding: const EdgeInsets.fromLTRB(14, 0, 14, 40), children: [
        Card(
          clipBehavior: Clip.antiAlias,
          child: Column(children: [
            Container(height: 84, decoration: BoxDecoration(gradient: LinearGradient(colors: [p.blue, p.blueInk]))),
            Transform.translate(
              offset: const Offset(0, -40),
              child: Column(children: [
                Container(decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: p.surface, width: 4)), child: Avatar(state: s, size: 80)),
                const SizedBox(height: 8),
                Text(prof.name.isEmpty ? 'Add your name' : prof.name, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: p.text)),
                Text('Chair of the board', style: TextStyle(fontSize: 14, color: p.muted)),
                const SizedBox(height: 10),
                QuickButton('Edit profile', onPressed: _editName),
                const SizedBox(height: 12),
                Row(children: [stat('$open', 'Open tasks'), stat('${s.people.length}', 'People'), stat('$held', 'Reviews held')]),
              ]),
            ),
          ]),
        ),
        _group('Account', [
          Line(lead: const Icon(Icons.badge_outlined), title: 'Name', sub: prof.name.isEmpty ? 'Not set' : prof.name, onTap: _editName, trailing: const Icon(Icons.chevron_right)),
          Line(lead: const Icon(Icons.mail_outline), title: 'Email', sub: 'Not set up', trailing: Tag('Soon')),
          Line(lead: const Icon(Icons.phone_outlined), title: 'Mobile', sub: 'Not set up', trailing: Tag('Soon'), divider: false),
        ]),
        _group('Security', [
          Line(
            lead: const Icon(Icons.fingerprint),
            title: 'Open with fingerprint',
            sub: !fingerHere ? 'No fingerprint set up on this phone' : (finger == true ? 'On · the password works too' : 'Off'),
            trailing: Switch(value: finger == true, onChanged: fingerHere && finger != null ? _toggleFinger : null),
          ),
          Line(
            lead: const Icon(Icons.timer_outlined),
            title: 'Lock after',
            sub: switch (s.lockMinutes) {
              null => 'Never · stays open until you lock it',
              0 => 'At once when you leave the app',
              final m => '${lockChoiceLabel(m)} untouched · every touch starts it again',
            },
            semantic: 'Lock after: ${lockChoiceLabel(s.lockMinutes)}. Change',
            trailing: const Icon(Icons.chevron_right),
            onTap: () async {
              // Keys as text: "never" must differ from closing the sheet (null).
              final v = await pickOne<String>(context,
                  title: 'Lock this phone after',
                  current: encodeLockMinutes(s.lockMinutes),
                  options: [for (final m in lockChoices) (encodeLockMinutes(m), lockChoiceLabel(m), null)]);
              if (v != null) await s.setLockMinutes(parseLockMinutes(v));
            },
          ),
          Line(lead: const Icon(Icons.lock_outline), title: 'Lock now', onTap: s.lock, trailing: const Icon(Icons.chevron_right), divider: false),
        ]),
        _group('This phone', [
          Line(
            lead: const Icon(Icons.sync),
            title: 'Sync now',
            sub: switch (s.sync) {
              SyncState.idle => s.refused > 0 ? s.syncNote : 'Synced',
              SyncState.syncing => 'Syncing…',
              SyncState.failed => s.syncError,
              SyncState.off => 'Not linked',
            },
            onTap: s.syncNow,
            trailing: const Icon(Icons.chevron_right),
          ),
          Line(lead: const Icon(Icons.shield_outlined), title: 'Locked on the server', sub: 'The server keeps only sealed records; it cannot read them', divider: false),
        ]),
        if (s.meter != null)
          _group('What PRFC may read', [
            Line(
              lead: const Icon(Icons.hourglass_empty),
              title: 'Screen time',
              sub: screenTimeWords(s),
              trailing: Semantics(
                label: 'Count screen time',
                child: Switch(value: s.screenTimeOn, onChanged: (on) => on ? turnOnScreenTime(context, s) : keepIt(context, () => s.setScreenTime(false), 'Screen time is off. Days already kept stay.')),
              ),
            ),
            Line(
              lead: const Icon(Icons.admin_panel_settings_outlined),
              title: "Android's “Usage access”",
              sub: s.usageAllowed ? 'Allowed. Take it back here too' : 'Give it or take it back',
              trailing: const Icon(Icons.chevron_right),
              onTap: () => openUsageSettings(context, s),
            ),
            for (final (kind, icon) in [('steps', Icons.directions_walk), ('sleep', Icons.bedtime_outlined), ('heart', Icons.monitor_heart_outlined)])
              Line(
                lead: Icon(icon),
                title: healthReadLabel[kind]!,
                sub: healthWords(s, kind),
                trailing: Semantics(
                  label: 'Read ${healthReadLabel[kind]!.toLowerCase()}',
                  child: Switch(value: s.healthOn.contains(kind), onChanged: (on) => on ? turnOnHealth(context, s, kind) : keepIt(context, () => s.setHealthRead(kind, false), '${healthReadLabel[kind]} is off. Days already kept stay.')),
                ),
              ),
            Line(
              lead: const Icon(Icons.favorite_border),
              title: 'Health Connect',
              sub: 'See or take back what it allows',
              trailing: const Icon(Icons.chevron_right),
              onTap: () => openHealthSettings(context, s),
            ),
            Line(lead: const Icon(Icons.block), title: 'Never read', sub: 'Contacts, messages, calls and location', divider: false),
          ]),
        _group('Reminders', [
          for (final (i, e) in reminderKinds.entries.indexed)
            Line(
              lead: const Icon(Icons.notifications_none),
              title: e.value.$1,
              sub: e.value.$2,
              trailing: Semantics(label: e.value.$1, child: Switch(value: s.remindersOn.contains(e.key), onChanged: (on) => s.setReminder(e.key, on))),
              divider: i < reminderKinds.length - 1,
            ),
        ]),
        _group('Appearance', [
          for (final (v, l, i) in [('dark', 'Black', Icons.dark_mode_outlined), ('peach', 'Peach', Icons.wb_sunny_outlined), ('light', 'Light', Icons.light_mode_outlined), ('plum', 'Plum', Icons.nights_stay_outlined), ('device', 'Same as the phone', Icons.brightness_auto)])
            Line(
              lead: Icon(i),
              title: l,
              sub: switch (v) { 'dark' => 'The default', 'device' => 'Peach by day, Plum when the phone is dark', _ => null },
              onTap: pickOf(prof.theme) == v
                  ? null
                  : () async {
                      final before = prof.theme;
                      await s.save(prof.update(s.clock(), theme: v));
                      if (context.mounted) toast(context, 'Look: $l.', undo: () => s.save(s.profile.update(s.clock(), theme: before)));
                    },
              trailing: pickOf(prof.theme) == v ? Icon(Icons.check, color: p.blue) : null,
              semantic: pickOf(prof.theme) == v ? '$l, chosen' : l,
            ),
          Line(
            lead: const Icon(Icons.colorize),
            title: 'Accent colour',
            sub: '${accentLabel[s.accent]} · this phone only',
            trailing: const Icon(Icons.chevron_right),
            onTap: () async {
              final v = await pickOne<String>(context, title: 'Accent colour', current: s.accent, options: [
                for (final e in accentLabel.entries) (e.key, e.value, tints[e.key] == null ? null : Icon(Icons.circle, color: Color(p.dark ? tints[e.key]!.$2.primary : tints[e.key]!.$1.primary))),
              ]);
              if (v != null) await s.setColours(accent: v);
            },
          ),
          Line(
            lead: const Icon(Icons.wallpaper),
            title: 'Background',
            sub: '${backLabel[s.back]} · this phone only',
            trailing: const Icon(Icons.chevron_right),
            onTap: () async {
              final v = await pickOne<String>(context, title: 'Background', current: s.back, options: [for (final e in backLabel.entries) (e.key, e.value, null)]);
              if (v != null) await s.setColours(back: v);
            },
          ),
          Line(
            lead: const Icon(Icons.auto_awesome_outlined),
            title: "What's new",
            sub: 'A short tour of the latest update',
            trailing: const Icon(Icons.chevron_right),
            onTap: () => openTour(context, s),
            divider: false,
          ),
        ]),
        _group('Privacy', [
          Line(
            lead: const Icon(Icons.lock_person_outlined),
            title: 'Private things',
            sub: '${s.privateHidden ? 'Hidden on this phone' : 'Shown'}: people, health, food, habits, reviews and everything marked Personal, money too',
            trailing: QuickButton(s.privateHidden ? 'Show' : 'Hide', onPressed: () => s.privateHidden ? showPrivateThings(context, s) : s.hidePrivate()),
          ),
          Line(
            lead: const Icon(Icons.visibility_off_outlined),
            title: 'Hide names in exports',
            sub: 'People become Person A, Person B…',
            trailing: Switch(value: prof.hideNames, onChanged: (v) => s.save(prof.update(s.clock(), hideNames: v))),
            divider: false,
          ),
        ]),
        const SizedBox(height: 16),
        FilledButton.icon(onPressed: s.lock, icon: const Icon(Icons.lock), label: const Text('Lock now')),
      ]),
    );
  }
}
