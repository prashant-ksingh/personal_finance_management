// The phone app's state: pairing, unlock, lock, saving and sync. Keys stay inside the Rust
// vault handle; Dart only sees the records it decrypted for the screen, and drops them on lock.

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import 'autolock.dart';
import 'board.dart';
import 'inbox.dart';
import 'catch_up.dart';
import 'colours.dart';
import 'day_alerts.dart';
import 'focus.dart';
import 'labels.dart';
import 'later.dart';
import 'life.dart';
import 'model.dart';
import 'notices.dart';
import 'on_top.dart';
import 'parts.dart';
import 'pending.dart';
import 'phone_health.dart';
import 'phone_meter.dart';
import 'rust/api/crypto.dart';
import 'share_door.dart';
import 'stickies.dart';
import 'sync.dart';
import 'usage.dart';
import 'private.dart';
import 'tasks.dart';
import 'tour.dart';
import 'views.dart';
import 'widgets.dart';
import 'weekly.dart';

/// What the app needs from the phone's store (DbStore on the phone, a memory store in tests).
abstract class PhoneStore implements RecordStore {
  Future<Uint8List?> header();
  Future<void> setHeader(Uint8List h);
  Future<ServerLink?> link();
  Future<void> setLink(ServerLink l);
}

/// Small settings of this phone (not records of the board), such as the lock time.
abstract class DeviceSettings {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
}

class MemorySettings implements DeviceSettings {
  final _kept = <String, String>{};
  @override
  Future<String?> read(String key) async => _kept[key];
  @override
  Future<void> write(String key, String value) async => _kept[key] = value;
}

/// Schedules the reminders; the phone uses local notifications, tests use a list.
abstract class Reminders {
  Future<void> replaceAll(List<Alert> alerts);
}

/// Fingerprint unlock (decision 2026-12-15: fingerprint OR password). The board password is kept
/// sealed by a key in the Android Keystore that only a fingerprint releases; a new fingerprint
/// enrolled on the phone voids it. The password always works; the server learns nothing.
abstract class FingerprintKey {
  Future<bool> available();
  Future<bool> isSet();

  /// Shows the fingerprint prompt; throws or returns null when it is cancelled or fails.
  Future<String?> read();
  Future<void> save(String password);
  Future<void> forget();
}

typedef VaultOpener = Future<Vault> Function(Uint8List header, String password);
typedef ApiFactory = Api Function(ServerLink link);
typedef Pairer = Future<ServerLink> Function(String base, String code, String name);

enum SyncState { off, idle, syncing, failed }

/// The server this build talks to when no QR code is used (set at build time).
const defaultServer = String.fromEnvironment('PRFC_API');

class AppState extends ChangeNotifier {
  AppState({
    required this.store,
    required this.reminders,
    VaultOpener? openVault,
    ApiFactory? api,
    Pairer? pair,
    DateTime Function()? clock,
    this.fingerprint,
    this.door,
    this.meter,
    DeviceSettings? settings,
  })  : _open = openVault ?? ((h, p) => Vault.unlock(header: h, password: p)),
        _api = api ?? ((l) => Api(l.base, l.token)),
        _pair = pair ?? ((b, c, n) => completePairing(b, c, n)),
        clock = clock ?? DateTime.now,
        settings = settings ?? MemorySettings();

  final PhoneStore store;
  final Reminders reminders;
  final VaultOpener _open;
  final ApiFactory _api;
  final Pairer _pair;
  final DateTime Function() clock;
  final FingerprintKey? fingerprint;
  final ShareDoor? door;

  /// Shared from another app and not kept yet. In memory only; it waits while the board is locked.
  Shared? shared;
  Future<void> _takeShared() async {
    final s = await door?.take();
    if (s == null) return;
    shared = s;
    notifyListeners();
  }

  final PhoneMeter? meter;

  /// This phone in the board's own records. Random, and of no use outside the board.
  String _phoneId = '';

  /// Android gives PRFC "Usage access" now.
  bool usageAllowed = false;

  /// Today so far: shown, never kept. Null until it is read.
  UsageDay? usageToday;

  /// What this phone may read; null means nothing was ever turned on.
  PhoneSetup? get phoneSetup {
    PhoneSetup? best;
    for (final p in latestOf(_whole<PhoneSetup>())) {
      if (p.phone == _phoneId && (best == null || p.created.compareTo(best.created) > 0)) best = p;
    }
    return best;
  }

  bool get screenTimeOn => phoneSetup?.screenTime ?? false;

  Future<void> setScreenTime(bool on) async {
    await _setUp((p, now) => p.changed(now, screenTime: on));
    if (!on) usageToday = null;
    await _reading; // one that began before the change
    await readPhone();
  }

  Future<void> _setUp(PhoneSetup Function(PhoneSetup p, DateTime now) change) async {
    if (_phoneId.isEmpty) {
      _phoneId = newId();
      await settings.write('phone_id', _phoneId);
    }
    final now = clock();
    await save(change(phoneSetup ?? PhoneSetup.fresh(_phoneId, now, newId()), now));
  }

  /// Which of steps, sleep and heart Health Connect lets PRFC read now.
  Set<String> healthGranted = {};

  /// Turned on here; Health Connect is asked separately ([PhoneMeter.askHealth]).
  Set<String> get healthOn => {...?phoneSetup?.health};

  Future<void> setHealthRead(String kind, bool on) async {
    await _setUp((p, now) => p.changed(now, health: on ? {...p.health, kind} : ({...p.health}..remove(kind))));
    await _reading; // one that began before the change
    await readPhone();
  }

  Future<void>? _reading;

  /// Reads what the owner turned on, and keeps each finished day once. Only while the board is
  /// open; a day that could not be read is simply missing.
  Future<void> readPhone() => _reading ??= _readPhone().whenComplete(() => _reading = null);

  Future<void> _readPhone() async {
    final m = meter, v = _vault;
    if (m == null || v == null) return;
    if (screenTimeOn) await _readUsage(m, v);
    if (_vault == v && healthOn.isNotEmpty) await _readHealth(m, v);
    if (_vault == v) notifyListeners();
  }

  Future<void> _readHealth(PhoneMeter m, Vault v) async {
    try {
      healthGranted = await m.healthState() == 'ready' ? await m.healthGranted() : {};
      final now = clock(), kinds = healthOn.intersection(healthGranted);
      if (kinds.isEmpty || _vault != v) return;
      final first = DateTime(now.year, now.month, now.day - 7);
      final read = await m.health(first, DateTime(now.year, now.month, now.day), kinds);
      for (final l in healthLogsFrom(read, _whole<HealthLog>(), first: localDay(first), now: now, id: newId)) {
        if (_vault != v || !healthOn.any((k) => healthKindOf[k] == l.kind)) return;
        await save(l);
      }
    } catch (_) {
      healthGranted = {};
    }
  }

  Future<void> _readUsage(PhoneMeter m, Vault v) async {
    try {
      usageAllowed = await m.usageAllowed();
      if (usageAllowed) {
        final now = clock();
        final first = DateTime(now.year, now.month, now.day - 7);
        // One day more is asked for, to see whether Android still has the first one in full.
        final read = await m.usage(DateTime(now.year, now.month, now.day - 8), now);
        final days = usageFromEvents(read.events, from: first, until: now, names: read.names, skip: read.skip);
        final today = localDay(now), have = {for (final u in _whole<Usage>()) if (u.phone == _phoneId) u.day};
        for (final d in days) {
          // Locked meanwhile, or another board opened: nothing is written there.
          if (_vault != v || !screenTimeOn) return;
          if (d.day == today) {
            usageToday = d;
          } else if (!have.contains(d.day)) {
            await save(Usage.fresh(d, _phoneId, now, newId()));
          }
        }
      }
    } catch (_) {
      usageAllowed = false;
    }
  }

  /// Hands it over, once.
  Shared? sharedNow() {
    final s = shared;
    shared = null;
    return s;
  }
  final DeviceSettings settings;

  /// Minutes without a touch before the board locks; null = never. A setting of this phone.
  int? lockMinutes = defaultLockMinutes;

  Future<void> setLockMinutes(int? m) async {
    lockMinutes = m;
    await settings.write('lock_minutes', encodeLockMinutes(m));
    notifyListeners();
  }

  /// What Today shows: personal, both or professional. A setting of this phone.
  String todayArea = 'both';

  Future<void> setTodayArea(String a) async {
    todayArea = a;
    notifyListeners();
    await settings.write('today_area', a);
  }

  /// The accent and background of this phone (D18), the saved task views (D8), the tour and setup (D10).
  String accent = 'look', back = 'look';
  List<TaskView> views = const [];
  bool tourSeen = true, setupHidden = true;

  /// Null when this phone has no fingerprint.
  bool? fingerOn;
  List<SetupStep> get setup => setupSteps(
        fingerprint: fingerOn,
        budget: _allEntries.any((e) => e.kind == 'budget'),
        person: _whole<Person>().isNotEmpty,
        spend: _allEntries.any((e) => e.kind == 'spend'),
      );

  Future<void> setColours({String? accent, String? back}) async {
    this.accent = accent ?? this.accent;
    this.back = back ?? this.back;
    notifyListeners();
    await settings.write('accent', this.accent);
    await settings.write('back', this.back);
  }

  Future<void> setViews(List<TaskView> all) async {
    views = all;
    notifyListeners();
    await settings.write('views', writeViews(all));
  }

  Future<void> sawTour() async {
    tourSeen = true;
    notifyListeners();
    await settings.write('tour', tour);
  }

  Future<void> hideSetup() async {
    setupHidden = true;
    notifyListeners();
    await settings.write('setup', 'hidden');
  }

  Future<void> checkFingerprint() async {
    final f = fingerprint;
    fingerOn = f == null || !await f.available() ? null : await fingerprintReady();
    notifyListeners();
  }

  /// Which reminders are on (D5, D6), and the running focus clock (D7).
  Set<String> remindersOn = reminderKinds.keys.toSet();
  Focus? focus;

  Future<void> setReminder(String kind, bool on) async {
    remindersOn = {...remindersOn}..remove(kind);
    if (on) remindersOn.add(kind);
    notifyListeners();
    await settings.write('reminders', remindersOn.join(','));
    await _remind();
  }

  Future<void> setFocus(Focus? f) async {
    focus = f;
    notifyListeners();
    await settings.write('focus', writeFocus(f));
    await _remind();
  }

  List<Alert> _alerts(List<Entry> entries, Iterable<Rec> others) {
    final now = clock(), f = focus, latest = latestVersions(entries);
    return [
      ...alertsFor(entries, now),
      ...dayAlerts(
        now: now,
        on: remindersOn,
        entries: latest,
        pending: others.whereType<Pending>(),
        people: !showPeople ? const [] : latestOf(others.whereType<Person>()).where((p) => p.status == 'active'),
        contacts: others.whereType<Contact>(),
      ),
      if (f != null && focusEnd(f).isAfter(now)) Alert(stableId('focus'), focusEnd(f), 'Time is up', latest.where((e) => e.id == f.taskId).firstOrNull?.text ?? 'Your focus time is over.', onTime: true),
    ]..sort((a, b) => a.at.compareTo(b.at));
  }

  Future<void> _remind() async {
    final whole = _alerts(_allEntries, _allOthers);
    final all = privateHidden ? quietAlerts(whole, _alerts(entries, others)) : whole;
    await reminders.replaceAll(all);
  }

  WidgetPref widgets = noPref;
  Future<void> setWidgets(WidgetPref p) async {
    widgets = p;
    notifyListeners();
    await settings.write('widgets', writePref(p));
  }

  List<Sticky> get stickies => pinned(_of<Sticky>());

  /// When this phone was last used, and when it was opened now; null the first time.
  DateTime? _looked, _since, _openedAt;
  DateTime? get since => _since;
  Set<String> newsRead = {};
  List<News> get news => _since == null || _openedAt == null ? const [] : catchUp(entries, limits, others, since: _since!, opened: _openedAt!, now: clock());
  int get newsUnread => news.where((n) => !newsRead.contains(n.key)).length;

  void readNews(Iterable<String> keys) {
    newsRead = {...newsRead, ...keys};
    notifyListeners();
  }

  Future<void> _look() async {
    _looked = clock();
    await settings.write('looked', _looked!.toIso8601String());
  }

  /// What is put off on this phone with "Later".
  Later later = {};

  Future<void> putOffItem(String key, int days) async {
    later = putOff(later, key, days, clock());
    notifyListeners();
    await settings.write('later', jsonEncode(later));
  }

  /// Everything waiting on the owner, also what is put off.
  List<TopRow> get waiting => _waiting.where((r) => !(privateHidden && const {'people', 'health', 'reviews'}.contains(r.tab))).toList();
  List<TopRow> get _waiting => notices(now: clock(), entries: latest, pending: pending, people: people, contacts: contacts, projects: projects, decisions: decisions, reviews: reviews, health: healthLogs, targets: targets);
  List<TopRow> get waitingNow => [for (final r in waiting) if (!isLater(later, r.key, clock())) r];

  /// The fingerprint can open the board on this phone now.
  Future<bool> fingerprintReady() async {
    final f = fingerprint;
    if (f == null) return false;
    try {
      return await f.available() && await f.isSet();
    } catch (_) {
      return false;
    }
  }

  /// Keeps the password behind the fingerprint, after checking that it opens this board.
  Future<void> turnOnFingerprint(String password) async {
    final f = fingerprint;
    if (f == null || !await f.available()) throw StateError('This phone has no fingerprint set up.');
    final h = await store.header();
    if (h == null) throw StateError('This phone is not paired yet.');
    try {
      (await _open(h, password)).dispose();
    } catch (_) {
      throw StateError("That password doesn't open this board.");
    }
    await f.save(password);
    await checkFingerprint();
  }

  Future<void> turnOffFingerprint() async {
    await fingerprint?.forget();
    await checkFingerprint();
  }

  Future<void> unlockWithFingerprint() async {
    final f = fingerprint;
    String? password;
    try {
      password = await f?.read();
    } catch (_) {
      password = null;
    }
    if (password == null) throw StateError('Fingerprint not read. Use your password.');
    await unlock(password);
  }

  bool ready = false;
  bool paired = false;
  Vault? _vault;
  ServerLink? _link;
  List<Entry> _allEntries = [];
  List<Rec> _allOthers = [];

  /// Private things are hidden on this phone (D11). Screens read [entries] and [others]; what is
  /// saved, synced and measured here is always the whole board.
  bool privateHidden = false;
  ({List<Entry> entries, List<Rec> others, int hidden})? _seeable;
  ({List<Entry> entries, List<Rec> others, int hidden}) get _seen =>
      !privateHidden ? (entries: _allEntries, others: _allOthers, hidden: 0) : (_seeable ??= withoutPrivate(_allEntries, _allOthers));
  List<Entry> get entries => _seen.entries;
  int get privateCount => _seen.hidden;

  /// T-5 stays T-5 when other tasks are hidden.
  Map<String, String> get taskNumbers => taskRefs(_allEntries);

  /// When reviews were held, also while their words are hidden.
  List<Review> get reviewsHeld => _whole<Review>().toList();

  Future<void> hidePrivate() => _setPrivate(true);

  /// Only with the password of this board, or the fingerprint.
  Future<void> showPrivate(String password) async {
    final h = await store.header();
    if (h == null) throw StateError('This phone is not paired yet.');
    Vault? again;
    try {
      again = await _open(h, password);
      // It must open this board, not the other one.
      final probe = _vault!.sealRecord(recordId: 'probe', version: BigInt.one, plaintext: utf8.encode('{}'));
      again.openRecord(recordId: 'probe', version: BigInt.one, envelope: probe);
    } catch (_) {
      throw StateError("That password doesn't open this board.");
    } finally {
      again?.dispose();
    }
    await _setPrivate(false);
  }

  Future<void> showPrivateWithFingerprint() async {
    String? password;
    try {
      password = await fingerprint?.read();
    } catch (_) {
      password = null;
    }
    if (password == null) throw StateError('Fingerprint not read. Use your password.');
    await showPrivate(password);
  }

  Future<void> _setPrivate(bool hidden) async {
    privateHidden = hidden;
    _seeable = null;
    notifyListeners();
    await settings.write('private', hidden ? 'hidden' : 'shown');
    await _remind();
  }

  List<Limit> limits = [];

  /// People, contacts, decisions, bylaws, projects, health, reviews and the profile (all versions).
  List<Rec> get others => _seen.others;
  SyncState sync = SyncState.off;
  String syncError = '';

  /// Records the server did not accept at the last sync; they stay on the phone.
  int refused = 0;

  /// A record was changed here and on another device; said until the owner closes it.
  String clash = '';
  void clashSeen() {
    clash = '';
    notifyListeners();
  }

  /// What is wrong with sync, in words; empty when nothing is.
  String get syncNote => sync == SyncState.failed ? syncError : refusedNote(refused);

  bool get unlocked => _vault != null;

  Future<void> start() async {
    lockMinutes = parseLockMinutes(await settings.read('lock_minutes'));
    final kept = await settings.read('today_area');
    todayArea = areas.contains(kept) ? kept! : 'both';
    later = readLater(await settings.read('later'));
    widgets = readPref(await settings.read('widgets'));
    privateHidden = await settings.read('private') == 'hidden';
    final a = await settings.read('accent'), b = await settings.read('back');
    accent = accentLabel.containsKey(a) ? a! : 'look';
    back = backLabel.containsKey(b) ? b! : 'look';
    views = readViews(await settings.read('views'));
    tourSeen = await settings.read('tour') == tour;
    setupHidden = await settings.read('setup') == 'hidden';
    remindersOn = readReminders(await settings.read('reminders'));
    focus = readFocus(await settings.read('focus'));
    _looked = DateTime.tryParse(await settings.read('looked') ?? '');
    _phoneId = await settings.read('phone_id') ?? '';
    _link = await store.link();
    paired = (await store.header()) != null && _link != null;
    ready = true;
    notifyListeners();
    door?.listen(_takeShared);
    unawaited(_takeShared());
  }

  /// QR from the website: the server, a one-time code and the locked header.
  Future<void> pairWithQr(PairingCode qr) async {
    final link = await _pair(qr.server, qr.code, 'Android phone');
    await store.setLink(link);
    await store.setHeader(qr.header);
    _link = link;
    paired = true;
    notifyListeners();
  }

  /// No QR: the pairing code and the recovery code from the paper. The header comes from its
  /// locked backup on the server (option C); a code with a typo is refused before the pairing
  /// code is spent.
  Future<void> pairWithCodes(String server, String pairCode, String recoveryCode) async {
    final backupId = headerBackupId(code: recoveryCode.trim());
    final link = await _pair(server, pairCode.trim(), 'Android phone');
    await store.setLink(link);
    _link = link;
    final api = _api(link);
    var after = 0;
    Uint8List? header;
    for (;;) {
      final page = await api.pull(after, pullBatch);
      for (final (_, r) in page.records) {
        if (r.id == backupId && r.version == 1) header = openHeaderBackup(code: recoveryCode.trim(), envelope: r.envelope);
      }
      if (page.next <= after || (page.records.length < pullBatch && !page.more)) break;
      after = page.next;
    }
    if (header == null) throw StateError('No recovery backup found. Use the QR code from the website instead.');
    await store.setHeader(header);
    paired = true;
    notifyListeners();
  }

  /// Opens the board (or the decoy: the password decides, and nothing on screen says which).
  Future<void> unlock(String password) async {
    final h = await store.header();
    if (h == null) throw StateError('This phone is not paired yet.');
    try {
      _vault = await _open(h, password);
    } catch (_) {
      throw StateError("That password doesn't open this board.");
    }
    await _load();
    _since = _looked;
    _openedAt = clock();
    newsRead = {};
    await _look();
    await checkFingerprint();
    unawaited(syncNow());
    unawaited(readPhone());
  }

  void lock() {
    if (_vault != null) unawaited(_look());
    _vault?.dispose();
    _vault = null;
    _allEntries = [];
    limits = [];
    _allOthers = [];
    _seeable = null;
    clash = '';
    usageToday = null;
    notifyListeners();
  }

  Iterable<T> _of<T extends Rec>() => others.whereType<T>();

  /// The whole board, for what this phone measures and reminds of, hidden or not.
  Iterable<T> _whole<T extends Rec>() => _allOthers.whereType<T>();
  List<Person> get people => !showPeople ? [] : latestOf(_of<Person>()).where((p) => p.status == 'active').toList()..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
  /// Every kept version of one person, for the rating's history.
  List<Person> personVersions(String id) => _of<Person>().where((p) => p.id == id).toList();
  List<Pending> get pending => _of<Pending>().toList();
  List<Contact> get contacts => !showPeople ? [] : _of<Contact>().toList();
  List<Decision> get decisions => latestOf(_of<Decision>());
  List<Point> get points => _of<Point>().toList();
  List<Bylaw> get bylaws => inForce(_of<Bylaw>());
  List<Project> get projects => latestOf(_of<Project>());
  List<HealthLog> get healthLogs => currentLogs(_of<HealthLog>());
  List<Habit> get habits => latestOf(_of<Habit>());
  List<HabitTick> get habitTicks => _of<HabitTick>().toList();
  List<Portion> get portions => _of<Portion>().toList();
  List<Meal> get meals => _of<Meal>().toList();
  List<Grocery> get groceries => groceryList(_of<Grocery>());
  List<MealPlan> get mealPlans => _of<MealPlan>().toList();
  List<({InboxItem item, String since})> get inbox => inboxList(_of<InboxItem>());
  List<UsageDay> get usage => usageDays(_of<Usage>());
  List<UsageLimit> get usageLimits => activeLimits(_of<UsageLimit>());
  LabelBook get labels => currentLabels(_of<LabelBook>());
  Planner get planner => currentPlanner(_of<Planner>());
  Map<String, num> get targets => currentTargets(_of<HealthTarget>());
  List<Review> get reviews => _of<Review>().toList();
  Profile get profile => currentProfile(_of<Profile>());
  List<Entry> get latest => latestVersions(entries);
  WeeklyData get weekly => WeeklyData(
        entries: entries, limits: limits, people: _of<Person>(), health: _of<HealthLog>(), targets: targets, meals: meals,
        habits: _of<Habit>(), ticks: habitTicks, usage: usage, usageLimits: usageLimits, inbox: inbox,
      );

  Future<void> _load() async {
    final v = _vault;
    if (v == null) return;
    final es = <Entry>[];
    final ls = <Limit>[];
    final os = <Rec>[];
    for (final r in await store.all()) {
      List<int> bytes;
      try {
        bytes = v.openRecord(recordId: r.id, version: BigInt.from(r.version), envelope: r.envelope);
      } catch (_) {
        continue; // the other vault's records (decoy or real) do not open: skipped silently
      }
      switch (decode(bytes, r.id, r.version)) {
        case EntryRecord(:final entry):
          es.add(entry);
        case LimitRecord(:final limit):
          ls.add(limit);
        case OtherRecord(:final rec):
          os.add(rec);
        case null:
          break;
      }
    }
    _allEntries = es;
    limits = ls;
    _allOthers = os;
    _seeable = null;
    await _remind();
  }

  Future<void> add(Entry e) => save(e);

  /// Seals and keeps any record (an [Entry] or a [Rec]): a change is always a new version.
  Future<void> save(Object r) async {
    final v = _vault;
    if (v == null) throw StateError('The board is locked.');
    // A new budget would take the place of the hidden one, unseen.
    if (privateHidden && r is Entry && r.kind == 'budget') throw ArgumentError('Show private things first: the budget is one of them.');
    await _look();
    var (id, version) = switch (r) {
      Entry e => (e.id, e.version),
      Limit l => (l.id, l.version),
      _ => ((r as Rec).id, r.version),
    };
    final free = await freeVersion(store, id, version);
    if (_vault != v) throw StateError('The board is locked.');
    if (free != version) {
      version = free;
      r = _atVersion(r, id, free);
    }
    final env = v.sealRecord(recordId: id, version: BigInt.from(version), plaintext: encodeAny(r));
    await store.add(StoredRecord(id, version, env));
    if (r is Entry) {
      _allEntries = [..._allEntries, r];
    } else if (r is Limit) {
      limits = [...limits, r];
    } else {
      _allOthers = [..._allOthers, r as Rec];
    }
    _seeable = null;
    notifyListeners();
    await _remind();
    unawaited(syncNow());
  }

  Object _atVersion(Object r, String id, int version) => switch (decode(utf8.encode(jsonEncode({...jsonDecode(utf8.decode(encodeAny(r))) as Map<String, Object?>, 'version': version})), id, version)) {
        EntryRecord(:final entry) => entry,
        LimitRecord(:final limit) => limit,
        OtherRecord(:final rec) => rec,
        null => throw StateError('That could not be saved.'),
      };

  String newId() => const Uuid().v4();

  Future<void>? _running;

  /// One sync at a time; a second call waits for the one already running.
  Future<void> syncNow() => _running ??= _sync().whenComplete(() => _running = null);

  Future<void> _sync() async {
    final link = _link;
    final v = _vault;
    if (link == null || v == null) return;
    sync = SyncState.syncing;
    notifyListeners();
    try {
      Vault open() => identical(_vault, v) ? v : throw StateError('The board is locked.');
      final keys = Keys(open: (r) {
        final vault = open();
        try {
          return jsonDecode(utf8.decode(vault.openRecord(recordId: r.id, version: BigInt.from(r.version), envelope: r.envelope))) as Map<String, Object?>;
        } catch (_) {
          return null; // the other board's
        }
      }, seal: (m) {
        final (id, version) = (m['id'] as String, m['version'] as int);
        return StoredRecord(id, version, open().sealRecord(recordId: id, version: BigInt.from(version), plaintext: utf8.encode(jsonEncode(m))));
      });
      final res = await syncOnce(store, _api(link), keys: keys);
      if (res.clashes.isNotEmpty && identical(_vault, v)) clash = clashNote(res.clashes);
      sync = SyncState.idle;
      syncError = '';
      refused = res.refused;
      if ((res.pulled.isNotEmpty || res.resaved > 0) && unlocked) await _load();
    } catch (e) {
      sync = SyncState.failed;
      syncError = syncProblem(e);
    }
    notifyListeners();
  }
}
