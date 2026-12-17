// Every other record the board keeps, as the phone sees it: people, contacts, decisions,
// points, bylaws, projects, health, reviews and the profile (habits and food: life.dart). The same JSON and the same
// rules as the website (web/src/people.ts, decisions.ts, projects.ts, health.ts,
// reviews.ts, profile.ts). Pure functions: no storage, no crypto. Anything unexpected
// from the store is refused (null), never guessed.

import 'board.dart';
import 'inbox.dart';
import 'life.dart';
import 'pending.dart';

typedef Json = Map<String, Object?>;

final _dayRe = RegExp(r'^\d{4}-\d{2}-\d{2}$');
bool _str(Object? v, int max) => v is String && v.length <= max;
bool _iso(Object? v) => v is String && v.contains('T') && DateTime.tryParse(v) != null;
bool _int(Object? v) => v is int && v >= 0 && v <= 9007199254740991;
String _need(String text, String what, int max) {
  final t = text.trim();
  if (t.isEmpty) throw ArgumentError('$what is empty');
  if (t.length > max) throw ArgumentError('$what is too long');
  return t;
}

/// Days since 1970 for YYYY-MM-DD (calendar days, no time zone).
int dayNumber(String d) {
  final p = d.split('-').map(int.parse).toList();
  return DateTime.utc(p[0], p[1], p[2]).millisecondsSinceEpoch ~/ 86400000;
}

/// A stored record: its JSON map, read through typed getters.
class Rec {
  Rec(this.m);
  final Json m;
  String get id => m['id'] as String;
  int get version => m['version'] as int;
  String get created => m['created'] as String;
  String get type => m['type'] as String;

  /// The next version with [patch] applied; null values in [patch] remove the field.
  Json bump(DateTime now, Json patch) {
    final n = Json.of(m)
      ..['version'] = version + 1
      ..['created'] = isoOf(now);
    patch.forEach((k, v) => v == null ? n.remove(k) : n[k] = v);
    return n;
  }
}

/// Newest version of each record id.
List<T> latestOf<T extends Rec>(Iterable<T> rows) {
  final best = <String, T>{};
  for (final r in rows) {
    final seen = best[r.id];
    if (seen == null || r.version > seen.version) best[r.id] = r;
  }
  return best.values.toList();
}

Rec? decodeOther(Json v, String id, int version) {
  if (v['id'] != id || v['version'] != version || !_iso(v['created'])) return null;
  switch (v['type']) {
    case 'person':
      return Person.valid(v) ? Person(v) : null;
    case 'contact':
      return Contact.valid(v, version) ? Contact(v) : null;
    case 'decision':
      return Decision.valid(v) ? Decision(v) : null;
    case 'point':
      return version == 1 && _str(v['decisionId'], 100) && _str(v['text'], maxText) ? Point(v) : null;
    case 'bylaw':
      return Bylaw.valid(v) ? Bylaw(v) : null;
    case 'project':
      return Project.valid(v) ? Project(v) : null;
    case 'health':
      return HealthLog.valid(v, version) ? HealthLog(v) : null;
    case 'healthTarget':
      return HealthTarget.valid(v, version) ? HealthTarget(v) : null;
    case 'review':
      return Review.valid(v) ? Review(v) : null;
    case 'inbox':
      return InboxItem.valid(v) ? InboxItem(v) : null;
    case 'pending':
      return Pending.valid(v) ? Pending(v) : null;
    case 'profile':
      return Profile.valid(v) ? Profile(v) : null;
    default:
      // Files and their chunks stay locked in the store and are synced untouched.
      return decodeLife(v, version);
  }
}

// ------------------------------------------------------------------ people

const personColours = {
  'red': (label: 'Harmful', hint: 'Keep away; spend nothing'),
  'orange': (label: 'Careful', hint: 'Mostly takes; keep it small'),
  'green': (label: 'Good', hint: 'Good for you'),
  'blue': (label: 'Priority', hint: 'Comes first'),
};
const howLabel = {'met': 'Met', 'call': 'Call', 'message': 'Message', 'helped': 'Helped them', 'other': 'Other'};

/// What each rating means, 0 (best) to 10 (harmful); the website's words (D26).
const ratingWords = [
  'Best: always good for me',
  'Very good: I can count on them',
  'Good: kind and fair',
  'Good: small things only',
  'Fine: keep an eye on it',
  'Careful: helpful sometimes, watch money',
  'Careful: more take than give',
  'Risky: say no to money',
  'Risky: keep it short',
  'Bad for me: see only when I must',
  'Harmful: keep away',
];
const _ratingFromColour = {'blue': 0, 'green': 3, 'orange': 5, 'red': 10};

/// Every change of the rating, newest first, read from the person's kept versions.
List<({String day, int value, String? why})> ratingHistory(Iterable<Person> versions, String id) {
  final out = <({String day, int value, String? why})>[];
  int? was;
  for (final p in versions.where((x) => x.id == id).toList()..sort((a, b) => a.version - b.version)) {
    final r = p.rating;
    if (r != null && r != was) out.add((day: localDay(DateTime.parse(p.created).toLocal()), value: r, why: p.ratingWhy));
    was = r;
  }
  return out.reversed.toList();
}

class Person extends Rec {
  Person(super.m);
  String get name => m['name'] as String;
  String get relation => m['relation'] as String;
  String get notes => m['notes'] as String;
  String get status => m['status'] as String;
  int? get keepInTouchDays => m['keepInTouchDays'] as int?;
  String? get colour => m['colour'] as String?;
  int? get monthlyLimit => m['monthlyLimit'] as int?;
  String? get known => m['known'] as String?;
  int? get rating => m['rating'] as int?;
  String? get ratingWhy => m['ratingWhy'] as String?;

  /// The rating to show: the one set, or the colour's starting number.
  int? get ratingShown => rating ?? _ratingFromColour[colour];

  static bool valid(Json v) =>
      v['name'] is String && (v['name'] as String).trim().isNotEmpty && (v['name'] as String).length <= 100 &&
      _str(v['relation'], 60) &&
      _str(v['notes'], maxText) &&
      (v['keepInTouchDays'] == null || (v['keepInTouchDays'] is int && (v['keepInTouchDays'] as int) >= 1 && (v['keepInTouchDays'] as int) <= 365)) &&
      (v['status'] == 'active' || v['status'] == 'archived') &&
      (v['colour'] == null || personColours.containsKey(v['colour'])) &&
      (v['monthlyLimit'] == null || _int(v['monthlyLimit'])) &&
      (v['known'] == null || _str(v['known'], 200)) &&
      (v['rating'] == null || (v['rating'] is int && (v['rating'] as int) >= 0 && (v['rating'] as int) <= 10)) &&
      (v['ratingWhy'] == null || (v['rating'] != null && _str(v['ratingWhy'], 200)));

  static Person fresh({required String name, required String relation, required DateTime now, required String id, int? keepInTouchDays, String notes = ''}) {
    final n = name.trim();
    if (n.isEmpty || n.length > 100) throw ArgumentError('Give a name.');
    if (keepInTouchDays != null && (keepInTouchDays < 1 || keepInTouchDays > 365)) throw ArgumentError('Keep in touch every 1 to 365 days.');
    final r = relation.trim();
    return Person({
      'type': 'person', 'id': id, 'version': 1, 'created': isoOf(now), 'name': n,
      'relation': r.length > 60 ? r.substring(0, 60) : r, 'notes': notes.length > maxText ? notes.substring(0, maxText) : notes, 'status': 'active',
      'keepInTouchDays': ?keepInTouchDays,
    });
  }

  static String _upTo(String s, int n) => s.length > n ? s.substring(0, n) : s;

  /// Who they are, how he knows them, and how often to be in touch (null = no reminder).
  Person about(DateTime now, {required String name, required String relation, required String known, required int? keepInTouchDays}) {
    final n = name.trim();
    if (n.isEmpty || n.length > 100) throw ArgumentError('Give a name.');
    if (keepInTouchDays != null && (keepInTouchDays < 1 || keepInTouchDays > 365)) throw ArgumentError('Keep in touch every 1 to 365 days.');
    final k = _upTo(known.trim(), 200);
    return Person(bump(now, {'name': n, 'relation': _upTo(relation.trim(), 60), 'known': k.isEmpty ? null : k, 'keepInTouchDays': keepInTouchDays}));
  }

  Person rated(int value, String why, DateTime now) {
    if (value < 0 || value > 10) throw ArgumentError('Pick a number from 0 to 10.');
    final w = _upTo(why.trim(), 200);
    return Person(bump(now, {'rating': value, 'ratingWhy': w.isEmpty ? null : w}));
  }

  /// A new version. Pass [clearColour] / [clearLimit] to remove them.
  Person update(DateTime now, {String? colour, int? monthlyLimit, String? notes, bool clearColour = false, bool clearLimit = false}) {
    if (colour != null && !personColours.containsKey(colour)) throw ArgumentError('Pick a colour.');
    if (monthlyLimit != null && monthlyLimit < 0) throw ArgumentError('A limit is zero or more rupees.');
    final patch = <String, Object?>{};
    if (colour != null) patch['colour'] = colour;
    if (clearColour) patch['colour'] = null;
    if (monthlyLimit != null) patch['monthlyLimit'] = monthlyLimit;
    if (clearLimit) patch['monthlyLimit'] = null;
    if (notes != null) patch['notes'] = notes.length > maxText ? notes.substring(0, maxText) : notes;
    return Person(bump(now, patch));
  }
}

class Contact extends Rec {
  Contact(super.m);
  String get personId => m['personId'] as String;
  String get day => m['day'] as String;
  String get how => m['how'] as String;
  String get note => m['note'] as String;
  String? get reason => m['reason'] as String?;

  static bool valid(Json v, int version) =>
      version == 1 && _str(v['personId'], 100) && v['day'] is String && _dayRe.hasMatch(v['day'] as String) &&
      howLabel.containsKey(v['how']) && _str(v['note'], maxText) &&
      (v['againstDecision'] == null || (v['againstDecision'] is String && v['reason'] is String && (v['reason'] as String).trim().isNotEmpty));

  static Contact fresh({required String personId, required String day, required String how, required String note, required DateTime now, required String id, String? againstDecision, String? reason}) {
    if (!_dayRe.hasMatch(day)) throw ArgumentError('Pick the day.');
    if (!howLabel.containsKey(how)) throw ArgumentError('Pick what happened.');
    final m = <String, Object?>{'type': 'contact', 'id': id, 'version': 1, 'created': isoOf(now), 'personId': personId, 'day': day, 'how': how, 'note': note.trim()};
    if (againstDecision != null) {
      final r = reason?.trim() ?? '';
      if (r.isEmpty) throw ArgumentError('Say why you went against the decision.');
      m['againstDecision'] = againstDecision;
      m['reason'] = r;
    }
    return Contact(m);
  }
}

String? lastContact(Person p, Iterable<Contact> contacts) {
  String? last;
  for (final c in contacts) {
    if (c.personId == p.id && (last == null || c.day.compareTo(last) > 0)) last = c.day;
  }
  return last;
}

int? daysSince(Person p, Iterable<Contact> contacts, DateTime now) {
  final last = lastContact(p, contacts);
  return last == null ? null : dayNumber(localDay(now)) - dayNumber(last);
}

bool dueForContact(Person p, Iterable<Contact> contacts, DateTime now) {
  final gap = p.keepInTouchDays;
  if (gap == null || p.status != 'active') return false;
  final since = lastContact(p, contacts) ?? localDay(DateTime.parse(p.created).toLocal());
  return dayNumber(localDay(now)) - dayNumber(since) >= gap;
}

bool _money(Entry e, String personId) => (e.kind == 'spend' || e.kind == 'received') && e.personId == personId && (e.amount ?? 0) > 0;

({int gave, int got, int monthGave, int monthGot}) personMoney(Iterable<Entry> latest, String personId, String month) {
  var gave = 0, got = 0, mg = 0, mr = 0;
  for (final e in latest) {
    if (!_money(e, personId)) continue;
    final inMonth = e.day.startsWith('$month-');
    if (e.kind == 'spend') {
      gave += e.amount!;
      if (inMonth) mg += e.amount!;
    } else {
      got += e.amount!;
      if (inMonth) mr += e.amount!;
    }
  }
  return (gave: gave, got: got, monthGave: mg, monthGot: mr);
}

List<Entry> personHistory(Iterable<Entry> latest, String personId) => latest.where((e) => _money(e, personId)).toList()
  ..sort((a, b) {
    final d = b.day.compareTo(a.day);
    return d != 0 ? d : b.created.compareTo(a.created);
  });

int overPersonLimit(Person p, Iterable<Entry> latest, String month, int amount) {
  final limit = p.monthlyLimit;
  if (limit == null) return 0;
  final over = personMoney(latest, p.id, month).monthGave + amount - limit;
  return over > 0 ? over : 0;
}

// ------------------------------------------------------------------ decisions

class Decision extends Rec {
  Decision(super.m);
  String get area => m['area'] as String;
  String get title => m['title'] as String;
  String get reason => m['reason'] as String;
  String get startedAt => m['startedAt'] as String;
  int get coolingHours => m['coolingHours'] as int;
  String? get endDate => m['endDate'] as String?;
  String get stored => m['status'] as String;
  String? get note => m['note'] as String?;
  String? get personId => m['personId'] as String?;

  /// Put in place (owner 2026-12-17, D24): 'implemented' or 'bylaw', and the day it takes effect.
  String? get placed => m['placed'] as String?;
  String? get effective => m['effective'] as String?;
  String? get bylawId => m['bylawId'] as String?;
  bool get review => m['review'] == true;

  static bool valid(Json v) =>
      areas.contains(v['area']) && _str(v['title'], 200) && (v['title'] as String).trim().isNotEmpty &&
      _str(v['reason'], maxText) && _iso(v['startedAt']) && (v['coolingHours'] == 24 || v['coolingHours'] == 48) &&
      (v['endDate'] == null || (v['endDate'] is String && _dayRe.hasMatch(v['endDate'] as String))) &&
      const ['cooling', 'withdrawn', 'overturned', 'completed'].contains(v['status']) &&
      (v['note'] == null || _str(v['note'], maxText)) && (v['personId'] == null || _str(v['personId'], 100)) &&
      (v['placed'] == null
          ? v['effective'] == null
          : const ['implemented', 'bylaw'].contains(v['placed']) && v['effective'] is String && _dayRe.hasMatch(v['effective'] as String)) &&
      (v['bylawId'] == null || (v['placed'] == 'bylaw' && _str(v['bylawId'], 100))) &&
      (v['review'] == null || v['review'] == true);

  static Decision fresh({required String area, required String title, required String reason, required int coolingHours, required DateTime now, required String id, String? endDate, String? personId}) {
    if (coolingHours != 24 && coolingHours != 48) throw ArgumentError('Cooling is 24 or 48 hours.');
    if (!areas.contains(area)) throw ArgumentError('Pick an area.');
    final r = reason.trim();
    return Decision({
      'type': 'decision', 'id': id, 'version': 1, 'created': isoOf(now), 'area': area,
      'title': _need(title, 'The decision', 200), 'reason': r.length > maxText ? r.substring(0, maxText) : r,
      'startedAt': isoOf(now), 'coolingHours': coolingHours, 'status': 'cooling',
      'endDate': ?endDate, 'personId': ?personId,
    });
  }

  DateTime get bindingAt => DateTime.parse(startedAt).add(Duration(hours: coolingHours));

  /// cooling, binding, withdrawn, overturned, completed or expired.
  String statusAt(DateTime now) {
    if (stored != 'cooling') return stored;
    if (now.isBefore(bindingAt)) return 'cooling';
    final end = endDate;
    if (end != null && localDay(now.toLocal()).compareTo(end) > 0) return 'expired';
    return 'binding';
  }

  bool closedAt(DateTime now) => const ['withdrawn', 'overturned', 'completed', 'expired'].contains(statusAt(now));

  /// The part of the Decisions page it is in: closed, pending, review, placed or locked.
  String sectionAt(DateTime now) {
    if (closedAt(now)) return 'closed';
    if (statusAt(now) == 'cooling') return 'pending';
    if (review) return 'review';
    return placed == null ? 'locked' : 'placed';
  }

  /// Why an action is refused, or null when it is allowed.
  String? refusal(String action, DateTime now, {bool inEveningReview = false}) {
    final s = statusAt(now);
    if (closedAt(now)) return 'This decision is closed.';
    switch (action) {
      case 'point':
        return null;
      case 'change':
      case 'withdraw':
        return s == 'cooling' ? null : 'It is binding now. Only the evening review can overturn it.';
      case 'complete':
        return s == 'binding' ? null : 'It is still cooling.';
      case 'review':
        return s == 'binding' ? null : 'It is still cooling: change or withdraw it instead.';
      case 'place':
        if (s != 'binding') return 'It is still cooling.';
        return bylawId == null ? null : 'It is a bylaw now. Bylaws change only in the monthly review.';
      case 'overturn':
        if (s == 'cooling') return 'It is still cooling: change or withdraw it instead.';
        return inEveningReview ? null : 'Only the evening review can overturn a binding decision.';
    }
    return 'Unknown action.';
  }

  Decision _act(String action, DateTime now, Json patch, {bool inEveningReview = false}) {
    final why = refusal(action, now, inEveningReview: inEveningReview);
    if (why != null) throw ArgumentError(why);
    return Decision(bump(now, patch));
  }

  Decision withdrawn(DateTime now) => _act('withdraw', now, {'status': 'withdrawn'});
  Decision completed(DateTime now) => _act('complete', now, {'status': 'completed'});

  /// Carried out, or sent to the bylaws, from a day on. It stays binding; a review mark is cleared.
  Decision put(String how, String day, DateTime now) {
    if (!const ['implemented', 'bylaw'].contains(how)) throw ArgumentError('Pick how it is put in place.');
    if (!_dayRe.hasMatch(day)) throw ArgumentError('Pick the day it takes effect.');
    return _act('place', now, {'placed': how, 'effective': day, 'review': null});
  }

  Decision marked(bool on, DateTime now) => _act('review', now, {'review': on ? true : null});
  Decision overturned(String conclusion, DateTime now, {required bool inEveningReview}) =>
      _act('overturn', now, {'status': 'overturned', 'note': _need(conclusion, 'The conclusion', maxText)}, inEveningReview: inEveningReview);

  /// The appeal: a changed decision cools again from now.
  Decision changed(DateTime now, {String? title, String? reason}) => _act('change', now, {
        'startedAt': isoOf(now),
        if (title != null) 'title': _need(title, 'The decision', 200),
        if (reason != null) 'reason': reason.trim(),
      });
}

class Point extends Rec {
  Point(super.m);
  String get decisionId => m['decisionId'] as String;
  String get text => m['text'] as String;
  static Point fresh(String decisionId, String text, DateTime now, String id) =>
      Point({'type': 'point', 'id': id, 'version': 1, 'created': isoOf(now), 'decisionId': decisionId, 'text': _need(text, 'The point', maxText)});
}

class Bylaw extends Rec {
  Bylaw(super.m);
  int get number => m['number'] as int;
  String get title => m['title'] as String;
  String get text => m['text'] as String;
  String get status => m['status'] as String;
  static bool valid(Json v) =>
      v['number'] is int && (v['number'] as int) > 0 && _str(v['title'], 200) && _str(v['text'], 5000) &&
      (v['status'] == 'in-force' || v['status'] == 'repealed');
}

List<Bylaw> inForce(Iterable<Bylaw> all) => latestOf(all).where((b) => b.status == 'in-force').toList()..sort((a, b) => a.number - b.number);

// ------------------------------------------------------------------ projects

const behindBy = 10;

/// 'active' is shown as In progress. Blocked always says why (owner 2026-12-17, D21).
const projectStatusLabel = {'backlog': 'Backlog', 'todo': 'Todo', 'active': 'In progress', 'blocked': 'Blocked', 'paused': 'Paused', 'done': 'Done', 'cancelled': 'Cancelled'};

class Project extends Rec {
  Project(super.m);
  String get name => m['name'] as String;
  String get area => m['area'] as String;
  String get start => m['start'] as String;
  String get due => m['due'] as String;
  int get progress => m['progress'] as int;
  String get status => m['status'] as String;
  String? get behindReason => m['behindReason'] as String?;
  String? get blockedReason => m['blockedReason'] as String?;

  /// Still to be finished: work and links can be filed under it.
  bool get open => status != 'done' && status != 'cancelled';

  static bool valid(Json v) =>
      v['name'] is String && (v['name'] as String).trim().isNotEmpty && (v['name'] as String).length <= 200 &&
      areas.contains(v['area']) &&
      v['start'] is String && _dayRe.hasMatch(v['start'] as String) &&
      v['due'] is String && _dayRe.hasMatch(v['due'] as String) && (v['due'] as String).compareTo(v['start'] as String) >= 0 &&
      v['progress'] is int && (v['progress'] as int) >= 0 && (v['progress'] as int) <= 100 &&
      projectStatusLabel.containsKey(v['status']) &&
      (v['status'] == 'blocked' ? _str(v['blockedReason'], maxBlocked) && (v['blockedReason'] as String).isNotEmpty : v['blockedReason'] == null) &&
      (v['behindReason'] == null || _str(v['behindReason'], maxText));

  /// Where progress should be today, rising evenly from start (0) to due date (100).
  int expected(DateTime now) {
    final today = dayNumber(localDay(now)), s = dayNumber(start), d = dayNumber(due);
    if (today <= s) return 0;
    if (today >= d) return 100;
    return ((today - s) / (d - s) * 100).round();
  }

  bool behind(DateTime now) {
    if (status != 'active' || progress >= 100) return false;
    if (localDay(now).compareTo(due) > 0) return true;
    return progress < expected(now) - behindBy;
  }

  String explainBehind(DateTime now) {
    final late = dayNumber(localDay(now)) - dayNumber(due);
    if (late > 0) return '$late day${late == 1 ? '' : 's'} past the due date.';
    return 'At $progress%; should be about ${expected(now)}%.';
  }

  Project withStatus(String status, DateTime now, {String? blockedBy}) {
    if (!projectStatusLabel.containsKey(status)) throw ArgumentError('Pick a status.');
    final r = blockedBy?.trim() ?? '';
    if (status == 'blocked' && (r.isEmpty || r.length > maxBlocked)) throw ArgumentError('Say what is blocking it.');
    return Project(bump(now, {'status': status, 'behindReason': null, 'blockedReason': status == 'blocked' ? r : null}));
  }

  Project withProgress(int value, DateTime now, {String? reason}) {
    if (value < 0) throw ArgumentError('Progress is a number from 0 to 100.');
    final p = value > 100 ? 100 : value;
    final st = p >= 100 ? 'done' : (status == 'done' ? 'active' : status);
    final r = reason?.trim();
    return Project(bump(now, {'progress': p, 'status': st, 'behindReason': (r == null || r.isEmpty) ? null : r}));
  }
}

// ------------------------------------------------------------------ health

const healthLabel = {'workout': 'Workout', 'walk': 'Walk', 'weight': 'Weight', 'sleep': 'Sleep', 'water': 'Water', 'mood': 'Mood', 'heart': 'Heart rate'};
const healthUnit = {'workout': 'minutes', 'walk': 'steps', 'weight': 'kg', 'sleep': 'hours', 'water': 'ml', 'mood': 'of 5', 'heart': 'beats a minute'};
const _healthRules = {
  'workout': (min: 1.0, max: 600.0, step: 1.0),
  'walk': (min: 1.0, max: 100000.0, step: 1.0),
  'weight': (min: 20.0, max: 300.0, step: 0.1),
  'sleep': (min: 0.5, max: 24.0, step: 0.25),
  'water': (min: 1.0, max: 10000.0, step: 1.0),
  'mood': (min: 1.0, max: 5.0, step: 1.0),
  'heart': (min: 30.0, max: 230.0, step: 1.0),
};
bool _healthValue(Object? kind, Object? value) {
  final r = _healthRules[kind];
  if (r == null || value is! num || !value.isFinite || value < r.min || value > r.max) return false;
  final steps = value / r.step;
  return (steps - steps.round()).abs() < 1e-9;
}

class HealthLog extends Rec {
  HealthLog(super.m);
  String get kind => m['kind'] as String;
  String get day => m['day'] as String;
  num get value => m['value'] as num;

  /// Read from Health Connect, one number for the day; not typed.
  bool get fromPhone => m['from'] == 'phone';
  String get note => m['note'] as String;
  bool get removed => m['removed'] == true;

  /// Takes it back: a second version that says so.
  HealthLog takenBack(DateTime now) => HealthLog(bump(now, {'removed': true}));

  static bool valid(Json v, int version) =>
      (v['removed'] == null ? version == 1 : v['removed'] == true && version > 1) && _healthValue(v['kind'], v['value']) && v['day'] is String && _dayRe.hasMatch(v['day'] as String) && _str(v['note'], maxText) && (v['from'] == null || v['from'] == 'phone');

  static HealthLog fresh({required String kind, required String day, required num value, required String note, bool fromPhone = false, required DateTime now, required String id}) {
    if (!_dayRe.hasMatch(day)) throw ArgumentError('Pick the day.');
    if (!_healthValue(kind, value)) {
      final r = _healthRules[kind];
      throw ArgumentError(r == null ? 'Pick what to log.' : '${healthLabel[kind]}: enter ${r.min.toStringAsFixed(r.step < 1 ? 1 : 0)} to ${r.max.toStringAsFixed(0)} ${healthUnit[kind]}.');
    }
    return HealthLog({'type': 'health', 'id': id, 'version': 1, 'created': isoOf(now), 'kind': kind, 'day': day, 'value': value, 'note': note.trim(), if (fromPhone) 'from': 'phone'});
  }
}

/// The logs that count: not the ones taken back.
List<HealthLog> currentLogs(Iterable<HealthLog> logs) {
  final gone = {for (final l in logs) if (l.removed) l.id};
  return [for (final l in logs) if (!gone.contains(l.id)) l];
}

/// Steps and sleep typed on a day the phone also counted are the same walk or night: the larger
/// one counts, never both.
List<HealthLog> counting(Iterable<HealthLog> logs) {
  final all = currentLogs(logs), phone = <String, num>{}, typed = <String, num>{};
  String key(HealthLog l) => '${l.kind} ${l.day}';
  for (final l in all) {
    if (l.kind != 'walk' && l.kind != 'sleep') continue;
    final k = key(l), seen = phone[k];
    if (l.fromPhone) {
      if (seen == null || l.value > seen) phone[k] = l.value;
    } else {
      typed[k] = (typed[k] ?? 0) + l.value;
    }
  }
  final used = <String>{};
  return [
    for (final l in all)
      if (phone[key(l)] == null || (l.fromPhone ? (typed[key(l)] ?? 0) <= phone[key(l)]! && l.value == phone[key(l)] && used.add(key(l)) : typed[key(l)]! > phone[key(l)]!)) l,
  ];
}

const targetLabel = {'workouts': 'Workouts a week', 'stepsPerDay': 'Steps a day', 'sleepHours': 'Sleep a night (hours)', 'waterMl': 'Water a day (ml)', 'proteinG': 'Protein a day (g)'};

class HealthTarget extends Rec {
  HealthTarget(super.m);
  String get target => m['target'] as String;
  num get amount => m['amount'] as num;
  static bool valid(Json v, int version) => version == 1 && targetLabel.containsKey(v['target']) && v['amount'] is num && (v['amount'] as num) > 0;
}

Map<String, num> currentTargets(Iterable<HealthTarget> targets) {
  final best = <String, HealthTarget>{};
  for (final t in targets) {
    final b = best[t.target];
    if (b == null || t.created.compareTo(b.created) > 0) best[t.target] = t;
  }
  return best.map((k, t) => MapEntry(k, t.amount));
}

DateTime _shift(DateTime d, int days) => DateTime(d.year, d.month, d.day + days, 12);

/// Monday to Sunday around this day (local time).
({String start, String end}) weekOf(DateTime now) {
  final back = (now.weekday + 6) % 7;
  return (start: localDay(_shift(now, -back)), end: localDay(_shift(now, 6 - back)));
}

class WeekSummary {
  WeekSummary(this.workouts, this.workoutMinutes, this.steps, this.stepsPerDay, this.sleepAverage, this.daily);
  final int workouts;
  final num workoutMinutes;
  final int steps;
  final int stepsPerDay;
  final double? sleepAverage;

  /// Steps for each day Monday to Sunday.
  final List<int> daily;
}

WeekSummary weekSummary(Iterable<HealthLog> logs, DateTime now) {
  final w = weekOf(now);
  final inWeek = counting(logs).where((l) => l.day.compareTo(w.start) >= 0 && l.day.compareTo(w.end) <= 0).toList();
  Iterable<HealthLog> of(String k) => inWeek.where((l) => l.kind == k);
  num sum(Iterable<HealthLog> ls) => ls.fold<num>(0, (s, l) => s + l.value);
  final daysSoFar = (now.weekday + 6) % 7 + 1;
  final sleep = of('sleep').toList();
  final steps = sum(of('walk')).round();
  final monday = dayNumber(w.start);
  final daily = List<int>.filled(7, 0);
  for (final l in of('walk')) {
    final i = dayNumber(l.day) - monday;
    if (i >= 0 && i < 7) daily[i] += l.value.round();
  }
  return WeekSummary(
    of('workout').length,
    sum(of('workout')),
    steps,
    (steps / daysSoFar).round(),
    sleep.isEmpty ? null : (sum(sleep) / sleep.length * 10).round() / 10,
    daily,
  );
}

// ------------------------------------------------------------------ reviews

const periods = ['evening', 'weekly', 'monthly', 'quarterly', 'halfyear', 'yearly'];
const periodLabel = {
  'evening': 'Evening review',
  'weekly': 'Weekly review',
  'monthly': 'Monthly review',
  'quarterly': 'Quarterly review',
  'halfyear': 'Six-monthly review',
  'yearly': 'Yearly review',
};

String periodKey(String period, DateTime now) {
  final y = now.year, m = now.month;
  switch (period) {
    case 'evening':
      return localDay(now);
    case 'weekly':
      final back = (now.weekday + 6) % 7;
      return 'W${localDay(DateTime(y, m, now.day - back, 12))}';
    case 'monthly':
      return '$y-${two(m)}';
    case 'quarterly':
      return '$y-Q${(m - 1) ~/ 3 + 1}';
    case 'halfyear':
      return '$y-H${m <= 6 ? 1 : 2}';
    default:
      return '$y';
  }
}

/// Start (included) and end (excluded) of a period, in local time.
({DateTime start, DateTime end}) periodBounds(String period, String key) {
  List<int> nums(String s) => s.split('-').map(int.parse).toList();
  switch (period) {
    case 'evening':
      final p = nums(key);
      return (start: DateTime(p[0], p[1], p[2]), end: DateTime(p[0], p[1], p[2] + 1));
    case 'weekly':
      final p = nums(key.substring(1));
      return (start: DateTime(p[0], p[1], p[2]), end: DateTime(p[0], p[1], p[2] + 7));
    case 'monthly':
      final p = nums(key);
      return (start: DateTime(p[0], p[1]), end: DateTime(p[0], p[1] + 1));
    case 'quarterly':
      final y = int.parse(key.substring(0, 4)), q = int.parse(key.substring(key.length - 1)) - 1;
      return (start: DateTime(y, q * 3 + 1), end: DateTime(y, q * 3 + 4));
    case 'halfyear':
      final y = int.parse(key.substring(0, 4)), h = int.parse(key.substring(key.length - 1)) - 1;
      return (start: DateTime(y, h * 6 + 1), end: DateTime(y, h * 6 + 7));
    default:
      final y = int.parse(key);
      return (start: DateTime(y), end: DateTime(y + 1));
  }
}

class Review extends Rec {
  Review(super.m);
  String get period => m['period'] as String;
  String get key => m['key'] as String;
  String get scheduledAt => m['scheduledAt'] as String;
  String get status => m['status'] as String;
  String? get conclusion => m['conclusion'] as String?;
  String? get absentReason => m['absentReason'] as String?;
  List<String>? get plan => (m['plan'] as List?)?.cast<String>();

  static bool valid(Json v) {
    final moves = v['moves'];
    return periods.contains(v['period']) && _str(v['key'], 12) && v['scheduledAt'] is String && DateTime.tryParse(v['scheduledAt'] as String) != null &&
        const ['scheduled', 'open', 'done', 'absent'].contains(v['status']) &&
        moves is List && moves.length <= 100 && moves.every((x) => x is Map && _iso(x['from']) && _iso(x['to']) && _iso(x['at'])) &&
        (v['conclusion'] == null || _str(v['conclusion'], maxText)) &&
        (v['plan'] == null || (v['plan'] is List && (v['plan'] as List).length <= 200 && (v['plan'] as List).every((x) => x is String))) &&
        (v['status'] != 'absent' || (v['absentReason'] is String && (v['absentReason'] as String).trim().isNotEmpty && (v['absentReason'] as String).length <= maxText));
  }

  static Review fresh(String period, DateTime now, String id) {
    final key = periodKey(period, now);
    final b = periodBounds(period, key);
    final at = period == 'evening' ? DateTime(b.start.year, b.start.month, b.start.day, 21) : DateTime(b.end.year, b.end.month, b.end.day - 1, 20);
    return Review({'type': 'review', 'id': id, 'version': 1, 'created': isoOf(now), 'period': period, 'key': key, 'scheduledAt': isoOf(at), 'status': 'scheduled', 'moves': <Object>[]});
  }

  Review started(DateTime now) {
    if (status != 'scheduled') throw ArgumentError('This review has already started or ended.');
    final b = periodBounds(period, key);
    if (!now.isBefore(b.end)) throw ArgumentError('Its period is over. Mark it Absent with the reason.');
    if (now.isBefore(b.start)) throw ArgumentError('Its period has not begun.');
    return Review(bump(now, {'status': 'open', 'startedAt': isoOf(now)}));
  }

  Review finished(String conclusion, DateTime now, {List<String>? plan}) {
    if (status != 'open') throw ArgumentError('Only an open review can be finished.');
    final c = conclusion.trim();
    return Review(bump(now, {'status': 'done', 'finishedAt': isoOf(now), 'conclusion': c.length > maxText ? c.substring(0, maxText) : c, 'plan': plan}));
  }

  Review absent(String reason, DateTime now) {
    if (status == 'done' || status == 'absent') throw ArgumentError('This review has already ended.');
    final why = reason.trim();
    if (why.isEmpty) throw ArgumentError('Say why the review could not happen.');
    return Review(bump(now, {'status': 'absent', 'absentReason': why}));
  }
}

Review? currentReview(Iterable<Review> all, String period, DateTime now) {
  final key = periodKey(period, now);
  final list = latestOf(all).where((r) => r.period == period && r.key == key).toList()..sort((a, b) => b.created.compareTo(a.created));
  return list.isEmpty ? null : list.first;
}

bool inReview(Iterable<Review> all, String period, DateTime now) {
  final r = currentReview(all, period, now);
  return r != null && r.status == 'open' && now.isBefore(periodBounds(r.period, r.key).end);
}

/// Evenings held one after another, up to today; tonight's counts once it is held.
int reviewStreak(Iterable<Review> all, DateTime now) {
  final held = {for (final r in latestOf(all)) if (r.period == 'evening' && r.status == 'done') r.key};
  String key(int back) => periodKey('evening', DateTime(now.year, now.month, now.day - back, 12));
  var n = 0;
  for (var back = held.contains(key(0)) ? 0 : 1; held.contains(key(back)); back++) {
    n++;
  }
  return n;
}

bool eveningDue(Iterable<Review> all, DateTime now) {
  final r = currentReview(all, 'evening', now) ?? Review.fresh('evening', now, 'not-saved');
  if (r.status == 'open') return true;
  return r.status == 'scheduled' && !now.isBefore(DateTime.parse(r.scheduledAt));
}

// ------------------------------------------------------------------ profile

/// A fixed UUID, the same as the website's: the server stores only UUID ids (2026-12-17).
const profileId = '70f11e00-0000-4000-8000-000000000001';

/// Before 2026-12-17 the profile was saved as "profile": still read, never sent (the server refuses it).
const legacyProfileId = 'profile';

/// The looks, the same list as the website. Black ('dark') is the default (owner 2026-12-17, D37).
/// 'system' is what a board holds where no look was ever picked, so it shows the default;
/// 'device' follows the phone: Peach by day, Plum at night.
const themes = ['system', 'peach', 'light', 'plum', 'dark', 'device'];

/// What the look list offers, the default first.
const themePicks = ['dark', 'peach', 'light', 'plum', 'device'];
String pickOf(String theme) => theme == 'system' ? 'dark' : theme;

class Profile extends Rec {
  Profile(super.m);
  String get name => m['name'] as String;
  String get theme => m['theme'] as String;
  bool get hideNames => m['hideNames'] as bool;

  static bool valid(Json v) =>
      (v['id'] == profileId || v['id'] == legacyProfileId) && _str(v['name'], 40) && themes.contains(v['theme']) && v['hideNames'] is bool;

  static final empty = Profile({'type': 'profile', 'id': profileId, 'version': 0, 'created': '', 'name': '', 'theme': 'system', 'hideNames': true});

  Profile update(DateTime now, {String? name, String? theme, bool? hideNames}) {
    final n = name?.trim();
    if (n != null && n.length > 40) throw ArgumentError('Keep the name under 40 characters.');
    if (theme != null && !themes.contains(theme)) throw ArgumentError('Choose a look: Black, Peach, Light, Plum or the phone setting.');
    return Profile(bump(now, {'id': profileId, 'name': ?n, 'theme': ?theme, 'hideNames': ?hideNames}));
  }
}

Profile currentProfile(Iterable<Profile> all) => all.fold(Profile.empty, (best, p) => p.version > best.version ? p : best);

String initials(String name) {
  final parts = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  return parts.isEmpty ? '?' : parts.take(2).map((w) => w[0].toUpperCase()).join();
}

/// Binding decisions about this person that helping them would go against.
List<Decision> conflicts(String personId, String how, Iterable<Decision> decisions, DateTime now) {
  if (how != 'helped') return [];
  return latestOf(decisions).where((d) => d.personId == personId && d.statusAt(now) == 'binding').toList();
}

HealthTarget newHealthTarget(String target, num amount, DateTime now, String id) {
  if (!targetLabel.containsKey(target)) throw ArgumentError('Pick a target.');
  if (!amount.isFinite || amount <= 0) throw ArgumentError('A target is more than zero.');
  return HealthTarget({'type': 'healthTarget', 'id': id, 'version': 1, 'created': isoOf(now), 'target': target, 'amount': amount});
}

Project newProject({required String name, required String area, required String start, required String due, required DateTime now, required String id}) {
  final n = _need(name, 'The project name', 200);
  if (!areas.contains(area)) throw ArgumentError('Pick an area.');
  if (!_dayRe.hasMatch(start) || !_dayRe.hasMatch(due)) throw ArgumentError('Pick a start and a due date.');
  if (due.compareTo(start) < 0) throw ArgumentError('The due date is before the start.');
  return Project({'type': 'project', 'id': id, 'version': 1, 'created': isoOf(now), 'name': n, 'area': area, 'start': start, 'due': due, 'progress': 0, 'status': 'active'});
}

/// Where this week falls short of the targets, in plain words.
List<String> shortfalls(Iterable<HealthLog> logs, Map<String, num> t, DateTime now) {
  final w = weekSummary(logs, now);
  final out = <String>[];
  if (t['workouts'] != null && w.workouts < t['workouts']!) out.add('Workouts: ${w.workouts} of ${t['workouts']} this week.');
  if (t['stepsPerDay'] != null && w.stepsPerDay < t['stepsPerDay']!) out.add('Steps: ${w.stepsPerDay} a day so far; target ${t['stepsPerDay']}.');
  if (t['sleepHours'] != null && w.sleepAverage != null && w.sleepAverage! < t['sleepHours']!) out.add('Sleep: ${w.sleepAverage} hours a night; target ${t['sleepHours']}.');
  return out;
}
