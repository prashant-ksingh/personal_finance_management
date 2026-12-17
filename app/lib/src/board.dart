// What the board records, as the phone sees it. The same rules as the website
// (web/src/records.ts and finance.ts): pure functions, no storage, no crypto.

import 'dart:convert';

import 'model.dart';

const areas = ['professional', 'both', 'personal'];
/// How money was paid or came in (the website's list).
const methods = ['upi', 'cash', 'card', 'bank', 'other'];
const methodLabel = {'upi': 'UPI', 'cash': 'Cash', 'card': 'Card', 'bank': 'Bank transfer', 'other': 'Other'};
const maxWhy = 500;
const areaLabel = {'professional': 'Professional', 'both': 'Both', 'personal': 'Personal'};

/// The switch on Today (owner 2026-12-17), in its order, with the short words of the tags.
const areaViews = [('personal', 'Personal'), ('both', 'Both'), ('professional', 'Work')];

/// Both shows everything; the others show their own records and those marked "both".
bool inView(String view, String area) => view == 'both' || area == 'both' || area == view;

/// Kinds written from the phone. `budget` is set on the website; `received` is money got from a person.
const kinds = ['note', 'task', 'schedule', 'spend'];
/// What income mostly is; a tap writes it (owner 2026-12-17, D36).
const incomes = ['Salary', 'Interest', 'Rent', 'Gift', 'Refund'];
const kindLabel = {'note': 'Note', 'task': 'Task', 'schedule': 'Schedule', 'spend': 'Spend', 'budget': 'Budget', 'received': 'Got money'};

/// Tasks as a work board (web/src/records.ts).
const taskStatuses = ['backlog', 'todo', 'progress', 'blocked', 'done', 'cancelled'];
const maxBlocked = 200;
const priorities = ['urgent', 'high', 'medium', 'low', 'none'];
const maxLabel = 40;

/// A time stamp the way the website writes it: UTC, milliseconds, Z.
String isoOf(DateTime d) {
  final u = d.toUtc();
  String p(int n, [int w = 2]) => n.toString().padLeft(w, '0');
  return '${p(u.year, 4)}-${p(u.month)}-${p(u.day)}T${p(u.hour)}:${p(u.minute)}:${p(u.second)}.${p(u.millisecond, 3)}Z';
}

const categories = ['food', 'transport', 'bills', 'family', 'health', 'work', 'shopping', 'other'];
const categoryLabel = {
  'food': 'Food',
  'transport': 'Transport',
  'bills': 'Bills',
  'family': 'Family',
  'health': 'Health',
  'work': 'Work',
  'shopping': 'Shopping',
  'other': 'Other',
};

const maxText = 2000;
final _day = RegExp(r'^\d{4}-\d{2}-\d{2}$');
final _time = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');

String two(int n) => n.toString().padLeft(2, '0');
String localDay(DateTime d) => '${d.year}-${two(d.month)}-${two(d.day)}';
String monthOf(DateTime d) => '${d.year}-${two(d.month)}';

/// Labels on one task.
const maxTaskLabels = 10;
bool _okLabels(Object? v, Object? first) =>
    v is List && v.length >= 2 && v.length <= maxTaskLabels && v.first == first && v.toSet().length == v.length && v.every((l) => l is String && l.isNotEmpty && l.length <= maxLabel);

bool _safeInt(Object? v) => v is int && v >= 0 && v <= 9007199254740991;

class Entry {
  Entry({
    required this.id,
    required this.version,
    required this.created,
    required this.day,
    required this.area,
    required this.kind,
    required this.text,
    this.time,
    this.amount,
    this.category,
    this.necessary,
    this.important,
    this.overReason,
    this.status,
    this.priority,
    this.due,
    this.label,
    this.labels,
    this.personId,
    this.why,
    this.notes,
    this.method,
    this.blockedReason,
    this.projectId,
  });

  final String id;
  final int version;
  final String created;
  final String day;
  final String area;
  final String kind;
  final String text;
  final String? time;
  final int? amount;
  final String? category;
  final bool? necessary;
  final bool? important;
  final String? overReason;

  /// Tasks: where it stands (null = todo), how urgent, when due, a short label.
  final String? status;
  final String? priority;
  final String? due;
  final String? label;

  /// Spends and money received: the person.
  final String? personId;

  /// Tasks: anything worth keeping with it (D29).
  final String? notes;

  /// Spends and money received: why it was paid, and how.
  final String? why;
  final String? method;

  /// Every label when there is more than one; the first is also [label] (D20).
  final List<String>? labels;
  List<String> get allLabels => labels ?? [?label];

  /// Tasks: what is blocking it (with status 'blocked'), and the project it belongs to.
  final String? blockedReason;
  final String? projectId;

  /// The next version, the same record with some fields changed. Pass a value of ''
  /// for [due], [label] or [projectId] to clear them. The reason goes when it is no longer blocked.
  Entry next(DateTime now, {String? text, String? status, String? priority, String? due, String? label, List<String>? labels, String? notes, bool? necessary, String? blockedReason, String? projectId}) => Entry(
        id: id,
        version: version + 1,
        created: isoOf(now),
        day: day,
        area: area,
        kind: kind,
        text: text ?? this.text,
        time: time,
        amount: amount,
        category: category,
        necessary: necessary ?? this.necessary,
        important: important,
        overReason: overReason,
        status: status ?? this.status,
        priority: priority ?? this.priority,
        due: due == '' ? null : (due ?? this.due),
        label: labels != null ? labels.firstOrNull : (label == '' ? null : (label ?? this.label)),
        labels: labels != null ? (labels.length > 1 ? labels : null) : (label == null ? this.labels : null),
        personId: personId,
        why: why,
        notes: notes == '' ? null : (notes ?? this.notes),
        method: method,
        blockedReason: (status ?? this.status) == 'blocked' ? (blockedReason ?? this.blockedReason) : null,
        projectId: projectId == '' ? null : (projectId ?? this.projectId),
      );

  /// The next version of a spend or money received with something put right; '' clears the person,
  /// the reason or how it was paid. The old version stays in the history.
  Entry editMoney(DateTime now, {String? text, int? amount, String? day, String? area, String? category, bool? necessary, String? method, String? personId, String? why, String? notes}) {
    if (kind != 'spend' && kind != 'received') throw ArgumentError('Only a spend or money received can be changed here.');
    final t = text?.trim(), w = why?.trim(), n = notes?.trim();
    if (n != null && n.length > maxText) throw ArgumentError('Keep the comment under $maxText letters.');
    if (t != null && t.length > maxText) throw ArgumentError('Keep it under $maxText letters.');
    if (amount != null && amount <= 0) throw ArgumentError('The amount must be more than zero.');
    if (day != null && !_day.hasMatch(day)) throw ArgumentError('Pick the day.');
    if (w != null && w.length > maxWhy) throw ArgumentError('Keep the reason under $maxWhy letters.');
    String? put(String? next, String? old) => next == null ? old : (next.isEmpty ? null : next);
    final who = put(personId, this.personId);
    return Entry(
      id: id,
      version: version + 1,
      created: isoOf(now),
      day: day ?? this.day,
      area: area ?? this.area,
      kind: kind,
      text: t ?? this.text,
      amount: amount ?? this.amount,
      category: kind == 'spend' ? (category ?? this.category) : this.category,
      necessary: kind == 'spend' ? (necessary ?? this.necessary) : this.necessary,
      important: important,
      overReason: overReason,
      personId: who,
      why: put(w, this.why),
      notes: put(n, this.notes),
      method: put(method, this.method),
    );
  }

  Map<String, Object> toJson() => {
        'id': id,
        'version': version,
        'created': created,
        'day': day,
        'area': area,
        'kind': kind,
        'text': text,
        'time': ?time,
        'amount': ?amount,
        'category': ?category,
        'necessary': ?necessary,
        'important': ?important,
        'overReason': ?overReason,
        'status': ?status,
        'priority': ?priority,
        'due': ?due,
        'label': ?label,
        'labels': ?labels,
        'personId': ?personId,
        'why': ?why,
        'notes': ?notes,
        'method': ?method,
        'blockedReason': ?blockedReason,
        'projectId': ?projectId,
      };

  /// The record as the website reads it; null when it is not a valid entry.
  static Entry? fromJson(Map<String, Object?> e, String id, int version) {
    final ok = e['id'] == id &&
        e['version'] == version &&
        e['created'] is String &&
        e['day'] is String &&
        _day.hasMatch(e['day'] as String) &&
        areas.contains(e['area']) &&
        (kinds.contains(e['kind']) || e['kind'] == 'budget' || e['kind'] == 'received') &&
        (e['status'] == null || taskStatuses.contains(e['status'])) &&
        (e['priority'] == null || priorities.contains(e['priority'])) &&
        (e['due'] == null || (e['due'] is String && _day.hasMatch(e['due'] as String))) &&
        (e['label'] == null || (e['label'] is String && (e['label'] as String).isNotEmpty && (e['label'] as String).length <= maxLabel)) &&
        (e['labels'] == null || _okLabels(e['labels'], e['label'])) &&
        (e['personId'] == null || (e['personId'] is String && (e['personId'] as String).isNotEmpty && (e['personId'] as String).length <= 100)) &&
        e['text'] is String &&
        (e['text'] as String).length <= maxText &&
        (e['time'] == null || (e['time'] is String && _time.hasMatch(e['time'] as String))) &&
        (e['amount'] == null || _safeInt(e['amount'])) &&
        (e['category'] == null || categories.contains(e['category'])) &&
        (e['necessary'] == null || e['necessary'] is bool) &&
        (e['important'] == null || e['important'] is bool) &&
        (e['overReason'] == null || (e['overReason'] is String && (e['overReason'] as String).length <= maxText)) &&
        (e['notes'] == null || (e['notes'] is String && (e['notes'] as String).isNotEmpty && (e['notes'] as String).length <= maxText)) &&
        (e['why'] == null || (e['why'] is String && (e['why'] as String).isNotEmpty && (e['why'] as String).length <= maxWhy)) &&
        (e['method'] == null || methods.contains(e['method'])) &&
        (e['status'] == 'blocked'
            ? e['blockedReason'] is String && (e['blockedReason'] as String).isNotEmpty && (e['blockedReason'] as String).length <= maxBlocked
            : e['blockedReason'] == null) &&
        (e['projectId'] == null || (e['projectId'] is String && (e['projectId'] as String).isNotEmpty && (e['projectId'] as String).length <= 100));
    if (!ok) return null;
    return Entry(
      id: id,
      version: version,
      created: e['created'] as String,
      day: e['day'] as String,
      area: e['area'] as String,
      kind: e['kind'] as String,
      text: e['text'] as String,
      time: e['time'] as String?,
      amount: e['amount'] as int?,
      category: e['category'] as String?,
      necessary: e['necessary'] as bool?,
      important: e['important'] as bool?,
      overReason: e['overReason'] as String?,
      status: e['status'] as String?,
      priority: e['priority'] as String?,
      due: e['due'] as String?,
      label: e['label'] as String?,
      labels: (e['labels'] as List?)?.cast<String>(),
      personId: e['personId'] as String?,
      why: e['why'] as String?,
      notes: e['notes'] as String?,
      method: e['method'] as String?,
      blockedReason: e['blockedReason'] as String?,
      projectId: e['projectId'] as String?,
    );
  }
}

class Limit {
  Limit(this.id, this.version, this.created, this.category, this.amount);
  final String id;
  final int version;
  final String created;
  final String category;
  final int amount;

  Map<String, Object> toJson() => {'type': 'limit', 'id': id, 'version': version, 'created': created, 'category': category, 'amount': amount};

  /// A monthly limit for one category (a change is a new limit; the newest wins).
  static Limit fresh(String category, int amount, DateTime now, String id) {
    if (!categories.contains(category)) throw ArgumentError('Pick a category.');
    if (amount <= 0) throw ArgumentError('A limit must be more than zero.');
    return Limit(id, 1, isoOf(now), category, amount);
  }

  static Limit? fromJson(Map<String, Object?> v, String id, int version) {
    final ok = v['type'] == 'limit' &&
        v['id'] == id &&
        v['version'] == version &&
        v['created'] is String &&
        categories.contains(v['category']) &&
        _safeInt(v['amount']) &&
        (v['amount'] as int) > 0;
    return ok ? Limit(id, version, v['created'] as String, v['category'] as String, v['amount'] as int) : null;
  }
}

/// A decrypted record the phone understands. Other kinds (decisions, reviews, files…) stay
/// locked in the phone's store and are synced untouched.
sealed class Decoded {}

class EntryRecord extends Decoded {
  EntryRecord(this.entry);
  final Entry entry;
}

class LimitRecord extends Decoded {
  LimitRecord(this.limit);
  final Limit limit;
}

/// People, contacts, decisions, bylaws, projects, health, reviews, the profile (model.dart).
class OtherRecord extends Decoded {
  OtherRecord(this.rec);
  final Rec rec;
}

Decoded? decode(List<int> bytes, String id, int version) {
  Object? v;
  try {
    v = jsonDecode(utf8.decode(bytes));
  } catch (_) {
    return null;
  }
  if (v is! Map<String, Object?>) return null;
  if (!v.containsKey('type')) {
    final e = Entry.fromJson(v, id, version);
    return e == null ? null : EntryRecord(e);
  }
  if (v['type'] == 'limit') {
    final l = Limit.fromJson(v, id, version);
    return l == null ? null : LimitRecord(l);
  }
  final r = decodeOther(v, id, version);
  return r == null ? null : OtherRecord(r);
}

/// Any record the phone writes, in its stored form.
List<int> encodeAny(Object r) => utf8.encode(jsonEncode(switch (r) {
      Entry e => e.toJson(),
      Limit l => l.toJson(),
      _ => (r as Rec).m,
    }));

/// The monthly budget is an entry of kind budget (as the website writes it from the money card).
Entry newBudget(int amount, DateTime now, String id) {
  if (amount <= 0) throw ArgumentError('A budget must be more than zero.');
  return Entry(id: id, version: 1, created: isoOf(now), day: localDay(now), area: 'personal', kind: 'budget', text: 'Monthly budget', amount: amount);
}

List<int> encode(Entry e) => utf8.encode(jsonEncode(e.toJson()));

Entry newEntry({
  required String area,
  required String kind,
  required String text,
  required DateTime now,
  required String id,
  String? day,
  String? time,
  int? amount,
  String? category,
  bool? necessary,
  String? overReason,
  String? status,
  String? priority,
  String? due,
  String? label,
  String? personId,
  String? blockedReason,
  String? projectId,
  String? notes,
}) {
  final t = text.trim();
  if (!areas.contains(area)) throw ArgumentError('Pick an area.');
  if (!kinds.contains(kind) && kind != 'received') throw ArgumentError('Pick what it is.');
  if (t.isEmpty && kind != 'spend' && kind != 'received') throw ArgumentError('Write something first.');
  if ((status != null || priority != null || due != null || label != null || projectId != null) && kind != 'task') {
    throw ArgumentError('Status, priority, due day, label and project are for tasks.');
  }
  final blocked = blockedReason?.trim() ?? '';
  if (status == 'blocked' && (blocked.isEmpty || blocked.length > maxBlocked)) throw ArgumentError('Say what is blocking it.');
  if (projectId != null && (projectId.isEmpty || projectId.length > 100)) throw ArgumentError('Pick a project.');
  if (status != null && !taskStatuses.contains(status)) throw ArgumentError('Pick a status.');
  if (priority != null && !priorities.contains(priority)) throw ArgumentError('Pick a priority.');
  if (due != null && !_day.hasMatch(due)) throw ArgumentError('A due day is YYYY-MM-DD.');
  final l = label?.trim();
  if (l != null && (l.isEmpty || l.length > maxLabel)) throw ArgumentError('A label is 1 to 40 letters.');
  if (personId != null) {
    if (kind != 'spend' && kind != 'received') throw ArgumentError('A person is named only on money.');
    if (personId.isEmpty || personId.length > 100) throw ArgumentError('Pick a person.');
  }
  if (kind == 'received' && (amount == null || amount <= 0)) throw ArgumentError('Money received needs an amount.');
  final said = notes?.trim() ?? '';
  if (said.length > maxText) throw ArgumentError('Keep the comment under $maxText letters.');
  if (t.length > maxText) throw ArgumentError('Keep it under $maxText letters.');
  if (day != null && !_day.hasMatch(day)) throw ArgumentError('A day is YYYY-MM-DD.');
  if (kind == 'schedule' && (time == null || !_time.hasMatch(time))) throw ArgumentError('Pick a time.');
  if (kind == 'spend') {
    if (amount == null || amount <= 0) throw ArgumentError('Write the amount, like 250 or 1,200.50.');
    if (category == null || !categories.contains(category)) throw ArgumentError('Pick what it was for.');
  }
  return Entry(
    id: id,
    version: 1,
    created: isoOf(now),
    day: day ?? localDay(now),
    area: area,
    kind: kind,
    text: t,
    time: kind == 'schedule' ? time : null,
    amount: kind == 'spend' || kind == 'received' ? amount : null,
    category: kind == 'spend' ? category : null,
    necessary: kind == 'spend' ? necessary : null,
    overReason: kind == 'spend' && overReason != null && overReason.trim().isNotEmpty ? overReason.trim() : null,
    status: status,
    priority: priority,
    due: due,
    label: l,
    personId: personId,
    blockedReason: status == 'blocked' ? blocked : null,
    projectId: projectId,
    notes: said.isEmpty ? null : said,
  );
}

// ------------------------------------------------------------------ money

/// "₹1,200.50" → 120050 paise. Anything else (negative, 3 decimals, words) → null.
int? parseRupees(String input) {
  final s = input.replaceAll(RegExp(r'[₹,\s]'), '');
  if (!RegExp(r'^\d{1,9}(\.\d{1,2})?$').hasMatch(s)) return null;
  final parts = s.split('.');
  final paise = parts.length > 1 ? parts[1].padRight(2, '0') : '00';
  return int.parse(parts[0]) * 100 + int.parse(paise);
}

/// 12000050 → "₹1,20,000.50" (Indian grouping, like the website).
String formatRupees(int paise) {
  final abs = paise.abs();
  final r = (abs ~/ 100).toString();
  String grouped;
  if (r.length <= 3) {
    grouped = r;
  } else {
    final last3 = r.substring(r.length - 3);
    var rest = r.substring(0, r.length - 3);
    final pairs = <String>[];
    while (rest.length > 2) {
      pairs.insert(0, rest.substring(rest.length - 2));
      rest = rest.substring(0, rest.length - 2);
    }
    if (rest.isNotEmpty) pairs.insert(0, rest);
    grouped = '${pairs.join(',')},$last3';
  }
  final p = abs % 100;
  return '${paise < 0 ? '−' : ''}₹$grouped${p != 0 ? '.${two(p)}' : ''}';
}

List<Entry> latestVersions(Iterable<Entry> entries) {
  final newest = <String, Entry>{};
  for (final e in entries) {
    final seen = newest[e.id];
    if (seen == null || e.version > seen.version) newest[e.id] = e;
  }
  return newest.values.toList();
}

class MoneyLeft {
  MoneyLeft(this.budget, this.spent);
  final int? budget;
  final int spent;
  int? get left => budget == null ? null : budget! - spent;
}

MoneyLeft moneyLeft(Iterable<Entry> entries, String month) {
  final current = latestVersions(entries);
  final budgets = current.where((e) => e.kind == 'budget' && e.amount != null).toList()
    ..sort((a, b) => a.created.compareTo(b.created));
  final spent = current
      .where((e) => e.kind == 'spend' && e.day.startsWith('$month-'))
      .fold<int>(0, (s, e) => s + (e.amount ?? 0));
  return MoneyLeft(budgets.isEmpty ? null : budgets.last.amount, spent);
}

/// What is left, spread over today and the days to the end of the month; whole rupees, in paise.
int leftToday(int left, DateTime now) {
  final days = DateTime(now.year, now.month + 1, 0).day - now.day + 1;
  return left <= 0 ? 0 : left ~/ days ~/ 100 * 100;
}

Map<String, int> currentLimits(Iterable<Limit> limits) {
  final out = <String, int>{};
  final newest = <String, String>{};
  for (final l in limits) {
    final seen = newest[l.category];
    if (seen == null || l.created.compareTo(seen) > 0) {
      newest[l.category] = l.created;
      out[l.category] = l.amount;
    }
  }
  return out;
}

/// What a new spend would break, in plain words. Empty when it is within every limit.
List<String> overLimits(Iterable<Entry> entries, Iterable<Limit> limits, String month, String category, int amount) {
  final out = <String>[];
  final limit = currentLimits(limits)[category];
  if (limit != null) {
    final before = latestVersions(entries)
        .where((e) => e.kind == 'spend' && e.day.startsWith('$month-') && (e.category ?? 'other') == category)
        .fold<int>(0, (s, e) => s + (e.amount ?? 0));
    final after = before + amount;
    if (after > limit) out.add('Over the ${categoryLabel[category]} limit by ${formatRupees(after - limit)}.');
  }
  final m = moneyLeft(entries, month);
  if (m.budget != null && m.spent + amount > m.budget!) {
    out.add('Over the monthly budget by ${formatRupees(m.spent + amount - m.budget!)}.');
  }
  return out;
}

// ------------------------------------------------------------------ today

List<Entry> scheduleFor(Iterable<Entry> entries, String day) {
  final out = latestVersions(entries).where((e) => e.kind == 'schedule' && e.day == day).toList()
    ..sort((a, b) => (a.time ?? '99:99').compareTo(b.time ?? '99:99'));
  return out;
}

/// Today's items by area, newest first (schedule items are shown on their own).
Map<String, List<Entry>> columns(Iterable<Entry> entries, String day) {
  final out = {for (final a in areas) a: <Entry>[]};
  for (final e in latestVersions(entries)) {
    if (e.day == day && e.kind != 'budget' && e.kind != 'schedule') out[e.area]!.add(e);
  }
  for (final a in areas) {
    out[a]!.sort((x, y) => y.created.compareTo(x.created));
  }
  return out;
}

// ------------------------------------------------------------------ reminders

class Alert {
  Alert(this.id, this.at, this.title, this.body, {this.onTime = false});

  /// Stable for the same item and moment, so scheduling twice replaces instead of doubling.
  final int id;
  final DateTime at;
  final String title;
  final String body;

  /// For a set time, so the phone's battery saver may not move it (it moves others by up to an hour).
  final bool onTime;
}

int stableId(String s) => _stableId(s);
int _stableId(String s) {
  var h = 0x811c9dc5;
  for (final c in utf8.encode(s)) {
    h ^= c;
    h = (h * 0x01000193) & 0x7fffffff;
  }
  return h;
}

/// Reminders for schedule items: 10 minutes before and at the time, only in the future,
/// for the next [days] days (decision 11: local notifications from the synced schedule).
List<Alert> alertsFor(Iterable<Entry> entries, DateTime now, {int days = 7}) {
  final out = <Alert>[];
  final end = now.add(Duration(days: days));
  for (final e in latestVersions(entries)) {
    if (e.kind != 'schedule' || e.time == null) continue;
    final d = DateTime.tryParse('${e.day}T${e.time}:00');
    if (d == null) continue;
    for (final before in const [10, 0]) {
      final at = d.subtract(Duration(minutes: before));
      if (!at.isAfter(now) || at.isAfter(end)) continue;
      out.add(Alert(
        _stableId('${e.id}:$before'),
        at,
        before == 0 ? 'Now: ${e.time}' : 'In 10 minutes: ${e.time}',
        e.text,
        onTime: true,
      ));
    }
  }
  out.sort((a, b) => a.at.compareTo(b.at));
  return out;
}

({int needed, int notNeeded, int unanswered}) necessity(Iterable<Entry> latest, String month) {
  var a = 0, b = 0, c = 0;
  for (final e in latest) {
    if (e.kind != 'spend' || !(month.isEmpty || e.day.startsWith('$month-'))) continue;
    final n = e.amount ?? 0;
    if (e.necessary == true) {
      a += n;
    } else if (e.necessary == false) {
      b += n;
    } else {
      c += n;
    }
  }
  return (needed: a, notNeeded: b, unanswered: c);
}
