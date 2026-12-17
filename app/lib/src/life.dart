// Habits, food, groceries and the owner's own portions (owner, 2026-12-17: generic first, customise
// later). The same JSON and the same rules as the website (web/src/life.ts); both run the cases in
// web/src/habit-cases.json. Amounts are always kept on the entry itself, so changing a portion later
// never changes what was eaten or drunk.

import 'board.dart';
import 'labels.dart';
import 'model.dart';
import 'stickies.dart';
import 'usage.dart';

final _dayRe = RegExp(r'^\d{4}-\d{2}-\d{2}$');
bool _isDay(Object? v) => v is String && _dayRe.hasMatch(v);
bool _isStr(Object? v, int max, [int min = 0]) => v is String && v.length <= max && v.trim().length >= min;
bool _isNum(Object? v, num min, num max) => v is num && v.isFinite && v >= min && v <= max;
bool _opt(Object? v, bool Function(Object?) ok) => v == null || ok(v);

String _text(String v, String what, int max) {
  final t = v.trim();
  if (t.isEmpty) throw ArgumentError(what);
  if (t.length > max) throw ArgumentError('That is too long ($max letters at most).');
  return t;
}

String _dayOk(String v) => _isDay(v) ? v : throw ArgumentError('Pick the day.');
String _cut(String v, int max) => v.length > max ? v.substring(0, max) : v;

/// 14.0 is kept as 14, so both devices write the same number.
num _neat(num v) => v == v.roundToDouble() ? v.round() : v;

/// 5200 is 5,200; 7.5 stays 7.5.
String nice(num v) {
  final s = '$v', dot = s.indexOf('.');
  final whole = formatRupees(v.truncate() * 100).substring(1);
  return dot < 0 || s.endsWith('.0') ? whole : '$whole${s.substring(dot)}';
}

/// 750 ml, 1.05 L.
String litres(num ml) => ml >= 1000 ? '${nice((ml / 10).round() / 100)} L' : '${nice(ml)} ml';

/// "1 piece", "2 pieces", "150 g".
String measure(num amount, String? unit) => '${nice(amount)} ${amount == 1 && unit == 'pieces' ? 'piece' : (unit ?? '')}'.trim();

// ------------------------------------------------------------------ habits

const habitModes = ['daily', 'challenge', 'without'];
const habitModeLabel = {'daily': 'Every day', 'challenge': 'Challenge', 'without': 'Days without'};

/// Each length is a level: 7 days is level 1, 30 days is level 4.
const challenges = [7, 14, 21, 30];
const habitWhens = ['morning', 'any', 'night'];
const habitWhenLabel = {'morning': 'Morning routine', 'any': 'Any time', 'night': 'Night routine'};

/// Offered at first; any other name is allowed.
const habitIdeas = [
  (name: 'Walk 30 minutes', mode: 'daily', when: 'any', days: 7),
  (name: 'Read 10 pages', mode: 'daily', when: 'night', days: 7),
  (name: 'Make the bed', mode: 'daily', when: 'morning', days: 7),
  (name: 'Early to bed', mode: 'challenge', when: 'any', days: 7),
  (name: 'No sugar', mode: 'without', when: 'any', days: 7),
  (name: 'No smoking', mode: 'without', when: 'any', days: 7),
];
const _milestones = [1, 3, 7, 14, 21, 30, 60, 90, 180, 365];

class Habit extends Rec {
  Habit(super.m);
  String get name => m['name'] as String;
  String get mode => m['mode'] as String;
  String get when => m['when'] as String;
  String get start => m['start'] as String;
  int? get days => m['days'] as int?;
  String get area => m['area'] as String;
  String get status => m['status'] as String;

  /// A group from the planner: "Study and reading" or one of the owner's own.
  String? get part => m['part'] as String?;

  static bool valid(Json v) =>
      _isStr(v['name'], 80, 1) && habitModes.contains(v['mode']) && habitWhens.contains(v['when']) && _isDay(v['start']) && areas.contains(v['area']) &&
      (v['mode'] == 'challenge' ? challenges.contains(v['days']) : v['days'] == null) &&
      (v['status'] == 'active' || v['status'] == 'archived') && _opt(v['part'], (x) => _isStr(x, 40, 1));

  static Habit fresh({required String name, required String mode, String when = 'any', required String start, int? days, required String area, String? part, required DateTime now, required String id}) {
    if (mode == 'challenge' && !challenges.contains(days)) throw ArgumentError('Pick 7, 14, 21 or 30 days.');
    return Habit({
      'type': 'habit', 'id': id, 'version': 1, 'created': isoOf(now), 'name': _text(name, 'Name it first.', 80), 'mode': mode, 'when': when, 'start': _dayOk(start),
      if (mode == 'challenge') 'days': days, 'area': area, 'status': 'active', 'part': ?part,
    });
  }

  Habit named(DateTime now, {required String name, required String when, required String? part}) => Habit(bump(now, {'name': _text(name, 'Name it first.', 80), 'when': when, 'part': part}));
  Habit withStatus(String status, DateTime now) => Habit(bump(now, {'status': status}));
}

/// One day's answer. The last one written for a day counts, so a tick can be taken back.
class HabitTick extends Rec {
  HabitTick(super.m);
  String get habitId => m['habitId'] as String;
  String get day => m['day'] as String;

  /// For "days without", false is a slip.
  bool get done => m['done'] as bool;
  static bool valid(Json v, int version) => version == 1 && _isStr(v['habitId'], 100, 1) && _isDay(v['day']) && v['done'] is bool;
  static HabitTick fresh(String habitId, String day, bool done, DateTime now, String id) =>
      HabitTick({'type': 'habitTick', 'id': id, 'version': 1, 'created': isoOf(now), 'habitId': habitId, 'day': _dayOk(day), 'done': done});
}

class HabitState {
  const HabitState({this.doneToday = false, this.slipped = false, required this.run, required this.best, this.level, this.day, this.count, this.state, this.next});

  /// [slipped]: days without, and this day's answer is a slip.
  final bool doneToday, slipped;

  /// Days in a row (or days without), now and the longest ever.
  final int run, best;

  /// Challenges: level, the day it is on, days done, and running, won or over.
  final int? level, day, count;
  final String? state;

  /// Days without: the next milestone.
  final int? next;
}

HabitState habitState(Habit h, Iterable<HabitTick> ticks, String today) {
  final last = <String, HabitTick>{};
  for (final t in ticks) {
    if (t.habitId == h.id && (last[t.day]?.created ?? '').compareTo(t.created) <= 0) last[t.day] = t;
  }
  final now = dayNumber(today), start = dayNumber(h.start);
  if (h.mode == 'without') {
    final slips = [for (final t in last.values) if (!t.done) dayNumber(t.day)].where((d) => d >= start && d <= now).toList()..sort();
    final from = [start, ...slips];
    final runs = [for (var i = 0; i < from.length; i++) (i + 1 < from.length ? from[i + 1] : now) - from[i]];
    final run = runs.last < 0 ? 0 : runs.last;
    return HabitState(
      slipped: last[today]?.done == false,
      run: run,
      best: runs.fold(0, (a, b) => b > a ? b : a),
      next: _milestones.firstWhere((m) => m > run, orElse: () => (run ~/ 365 + 1) * 365),
    );
  }
  final done = {for (final t in last.values) if (t.done && dayNumber(t.day) <= now) dayNumber(t.day)};
  final doneToday = done.contains(now);
  var run = 0;
  for (var d = doneToday ? now : now - 1; done.contains(d); d--) {
    run++;
  }
  var best = 0;
  for (final d in done) {
    if (done.contains(d - 1)) continue;
    var k = 1;
    while (done.contains(d + k)) {
      k++;
    }
    if (k > best) best = k;
  }
  if (h.mode == 'daily') return HabitState(doneToday: doneToday, run: run, best: best);
  final days = h.days!;
  final count = done.where((d) => d >= start && d < start + days).length;
  return HabitState(
    doneToday: doneToday,
    run: run,
    best: best,
    level: challenges.indexOf(days) + 1,
    day: (now - start + 1).clamp(1, days),
    count: count,
    state: count == days ? 'won' : (now >= start + days ? 'over' : 'running'),
  );
}

// ------------------------------------------------------------------ portions and water

const units = ['g', 'ml', 'pieces'];
const waterSteps = [250, 500];
const waterGoalMl = 2000;
const proteinGoalG = 60;

/// The owner's own container or serving: "Green tin bottle, 750 ml".
class Portion extends Rec {
  Portion(super.m);
  String get use => m['use'] as String;
  String get name => m['name'] as String;
  num get amount => m['amount'] as num;
  String get unit => m['unit'] as String;
  num? get protein => m['protein'] as num?;
  num? get kcal => m['kcal'] as num?;
  String? get icon => m['icon'] as String?;
  num get order => m['order'] as num;
  bool get hidden => m['hidden'] == true;

  static bool valid(Json v) =>
      (v['use'] == 'food' || (v['use'] == 'water' && v['unit'] == 'ml')) && _isStr(v['name'], 60, 1) && _isNum(v['amount'], 0.1, 10000) && units.contains(v['unit']) &&
      _opt(v['protein'], (x) => _isNum(x, 0, 500)) && _opt(v['kcal'], (x) => _isNum(x, 0, 10000)) && _opt(v['icon'], (x) => _isStr(x, 16)) && _isNum(v['order'], -1e15, 1e15) && _opt(v['hidden'], (x) => x is bool);

  static Portion _checked(Json v) {
    _text(v['name'] as String, 'Name it first.', 60);
    if (!_isNum(v['amount'], 0.1, 10000)) throw ArgumentError('How much is it? Enter a number.');
    if (v['use'] == 'water' && v['unit'] != 'ml') throw ArgumentError('Water is measured in ml.');
    if (!valid(v)) throw ArgumentError('Protein and kcal are numbers.');
    return Portion(v);
  }

  static Portion fresh({required String use, required String name, required num? amount, required String unit, num? protein, num? kcal, String? icon, required DateTime now, required String id}) => _checked({
        'type': 'portion', 'id': id, 'version': 1, 'created': isoOf(now), 'use': use, 'name': name.trim(), 'amount': amount ?? 0, 'unit': unit,
        'protein': ?protein, 'kcal': ?kcal, 'icon': ?icon, 'order': now.millisecondsSinceEpoch,
      });

  /// null in [patch] clears a field.
  Portion changed(DateTime now, Json patch) => _checked(bump(now, {...patch, if (patch['name'] case final String n) 'name': n.trim()}));
}

List<Portion> allPortions(Iterable<Portion> all, String use) =>
    latestOf(all).where((p) => p.use == use).toList()..sort((a, b) => a.order != b.order ? a.order.compareTo(b.order) : a.id.compareTo(b.id));
List<Portion> portionsFor(Iterable<Portion> all, String use) => allPortions(all, use).where((p) => !p.hidden).toList();

({num ml, num goal}) waterToday(Iterable<HealthLog> logs, Map<String, num> targets, String today) => (
      ml: currentLogs(logs).where((l) => l.kind == 'water' && l.day == today).fold<num>(0, (s, l) => s + l.value),
      goal: targets['waterMl'] ?? waterGoalMl,
    );

// ------------------------------------------------------------------ food

/// Rough guides, not exact figures. The same list as web/src/foods.json.
const foods = [
  (name: 'Dal', amount: 150, unit: 'g', protein: 9, kcal: 150),
  (name: 'Rice', amount: 150, unit: 'g', protein: 4, kcal: 195),
  (name: 'Roti', amount: 1, unit: 'pieces', protein: 3, kcal: 110),
  (name: 'Egg', amount: 1, unit: 'pieces', protein: 6, kcal: 75),
  (name: 'Paneer', amount: 100, unit: 'g', protein: 18, kcal: 290),
  (name: 'Soya chunks (dry)', amount: 50, unit: 'g', protein: 26, kcal: 170),
  (name: 'Chicken', amount: 100, unit: 'g', protein: 27, kcal: 165),
  (name: 'Milk', amount: 250, unit: 'ml', protein: 8, kcal: 155),
  (name: 'Curd', amount: 150, unit: 'g', protein: 5, kcal: 95),
  (name: 'Peanuts', amount: 30, unit: 'g', protein: 8, kcal: 170),
  (name: 'Oats', amount: 40, unit: 'g', protein: 5, kcal: 150),
  (name: 'Bread', amount: 1, unit: 'pieces', protein: 3, kcal: 75),
  (name: 'Banana', amount: 1, unit: 'pieces', protein: 1, kcal: 105),
];

/// The same food in another amount.
({num amount, num? protein, num? kcal}) scaled(num base, num? protein, num? kcal, num amount) {
  final x = amount / base;
  return (amount: amount, protein: protein == null ? null : _neat((protein * x * 10).round() / 10), kcal: kcal == null ? null : (kcal * x).round());
}

const mealKinds = ['breakfast', 'lunch', 'snack', 'dinner'];
const mealLabel = {'breakfast': 'Breakfast', 'lunch': 'Lunch', 'snack': 'Snack', 'dinner': 'Dinner'};
String mealNow(DateTime now) => switch (now.hour) { >= 4 && < 11 => 'breakfast', >= 11 && < 16 => 'lunch', >= 16 && < 19 => 'snack', _ => 'dinner' };

class Meal extends Rec {
  Meal(super.m);
  String get day => m['day'] as String;
  String get meal => m['meal'] as String;
  String get text => m['text'] as String;
  String get place => m['place'] as String;
  String get area => m['area'] as String;
  num? get amount => m['amount'] as num?;
  String? get unit => m['unit'] as String?;
  num? get protein => m['protein'] as num?;
  num? get kcal => m['kcal'] as num?;
  String? get note => m['note'] as String?;

  /// The spend it cost (one entry, shown in Money too), and a sealed picture.
  String? get spendId => m['spendId'] as String?;
  String? get photoId => m['photoId'] as String?;
  bool get removed => m['removed'] == true;

  static bool valid(Json v) =>
      _isDay(v['day']) && mealKinds.contains(v['meal']) && _isStr(v['text'], 200, 1) && (v['place'] == 'home' || v['place'] == 'outside') && areas.contains(v['area']) &&
      _opt(v['amount'], (x) => _isNum(x, 0, 10000)) && _opt(v['unit'], units.contains) && _opt(v['protein'], (x) => _isNum(x, 0, 500)) && _opt(v['kcal'], (x) => _isNum(x, 0, 10000)) &&
      _opt(v['spendId'], (x) => _isStr(x, 100, 1)) && _opt(v['photoId'], (x) => _isStr(x, 100, 1)) && _opt(v['note'], (x) => _isStr(x, 2000)) && _opt(v['removed'], (x) => x is bool);

  static Meal _checked(Json v) {
    _text(v['text'] as String, 'Write what you ate.', 200);
    if (!valid(v)) throw ArgumentError('Check the amounts: they are numbers, zero or more.');
    return Meal(v);
  }

  static Meal fresh({required String day, required String meal, required String text, required String place, required String area, num? amount, String? unit, num? protein, num? kcal, String? spendId, String? note, required DateTime now, required String id}) => _checked({
        'type': 'meal', 'id': id, 'version': 1, 'created': isoOf(now), 'day': _dayOk(day), 'meal': meal, 'text': text.trim(), 'place': place, 'area': area,
        'amount': ?amount, 'unit': ?(amount == null ? null : unit), 'protein': ?protein, 'kcal': ?kcal, 'spendId': ?spendId, 'note': ?((note ?? '').trim().isEmpty ? null : note!.trim()),
      });

  /// null in [patch] clears a field.
  Meal changed(DateTime now, Json patch) => _checked(bump(now, patch));
}

({List<Meal> meals, num protein, num kcal, num goal}) foodOn(Iterable<Meal> all, Map<String, num> targets, String day) {
  final meals = latestOf(all).where((m) => !m.removed && m.day == day).toList()..sort((a, b) => a.meal != b.meal ? mealKinds.indexOf(a.meal).compareTo(mealKinds.indexOf(b.meal)) : a.created.compareTo(b.created));
  num sum(num? Function(Meal) f) => _neat((meals.fold<num>(0, (s, m) => s + (f(m) ?? 0)) * 10).round() / 10);
  return (meals: meals, protein: sum((m) => m.protein), kcal: sum((m) => m.kcal), goal: targets['proteinG'] ?? proteinGoalG);
}

// ------------------------------------------------------------------ groceries and the week's meals

class Grocery extends Rec {
  Grocery(super.m);
  String get text => m['text'] as String;

  /// "2 L", "1 kg": as the owner writes it.
  String get qty => m['qty'] as String;
  bool get got => m['got'] as bool;
  bool get removed => m['removed'] == true;
  static bool valid(Json v) => _isStr(v['text'], 120, 1) && _isStr(v['qty'], 40) && v['got'] is bool && _opt(v['removed'], (x) => x is bool);
  static Grocery fresh(String text, String qty, DateTime now, String id) =>
      Grocery({'type': 'grocery', 'id': id, 'version': 1, 'created': isoOf(now), 'text': _text(text, 'Write what to buy.', 120), 'qty': _cut(qty.trim(), 40), 'got': false});
  Grocery withGot(bool got, DateTime now) => Grocery(bump(now, {'got': got}));
  Grocery takenOff(DateTime now) => Grocery(bump(now, {'removed': true}));
}

/// To buy first, then what is already got; in the order written.
List<Grocery> groceryList(Iterable<Grocery> all) {
  final list = latestOf(all).where((g) => !g.removed);
  return [...list.where((g) => !g.got), ...list.where((g) => g.got)];
}

class MealPlan extends Rec {
  MealPlan(super.m);
  String get day => m['day'] as String;
  String get meal => m['meal'] as String;

  /// Empty clears it.
  String get text => m['text'] as String;
  static bool valid(Json v, int version) => version == 1 && _isDay(v['day']) && mealKinds.contains(v['meal']) && _isStr(v['text'], 120);
  static MealPlan fresh(String day, String meal, String text, DateTime now, String id) =>
      MealPlan({'type': 'mealPlan', 'id': id, 'version': 1, 'created': isoOf(now), 'day': _dayOk(day), 'meal': meal, 'text': _cut(text.trim(), 120)});
}

String planFor(Iterable<MealPlan> all, String day, String meal) {
  MealPlan? best;
  for (final p in all) {
    if (p.day == day && p.meal == meal && (best == null || p.created.compareTo(best.created) >= 0)) best = p;
  }
  return best?.text ?? '';
}

// ------------------------------------------------------------------ the planner: which parts show

const plannerParts = ['water', 'mood', 'routines', 'study', 'food', 'groceries', 'mealPlan'];
const plannerLabel = {'water': 'Water', 'mood': 'Mood', 'routines': 'Morning and night routines', 'study': 'Study and reading', 'food': 'Meals and protein', 'groceries': 'Groceries', 'mealPlan': 'Meals for the week'};

/// One record, like the profile: the same fixed UUID on every device.
const plannerId = '70f11e00-0000-4000-8000-000000000002';
const maxOwnParts = 10;

class Planner extends Rec {
  Planner(super.m);

  /// Switched off: not shown, nothing is lost.
  List<String> get off => (m['off'] as List).cast<String>();

  /// The owner's own groups of habits: "Gym log".
  List<String> get own => (m['own'] as List).cast<String>();
  bool on(String part) => !off.contains(part);

  static final basic = Planner({'type': 'planner', 'id': plannerId, 'version': 0, 'created': '', 'off': ['study'], 'own': <String>[]});
  static bool valid(Json v) {
    final off = v['off'], own = v['own'];
    return v['id'] == plannerId && off is List && off.every(plannerParts.contains) && own is List && own.length <= maxOwnParts && own.every((x) => _isStr(x, 40, 1));
  }

  Planner changed(DateTime now, {required List<String> off, required List<String> own}) {
    final names = [for (final x in own) _text(x, 'Name it first.', 40)];
    if ({for (final x in [...names, plannerLabel['study']!]) x.toLowerCase()}.length <= names.length) throw ArgumentError('That name is there already.');
    if (names.length > maxOwnParts) throw ArgumentError('Up to $maxOwnParts parts of your own.');
    return Planner(bump(now, {'off': [for (final x in plannerParts) if (off.contains(x)) x], 'own': names}));
  }
}

Planner currentPlanner(Iterable<Planner> all) => all.fold(Planner.basic, (best, p) => p.version > best.version ? p : best);

/// The names a habit can be put under, besides the routines.
List<String> plannerGroups(Planner p) => [if (p.on('study')) plannerLabel['study']!, ...p.own];

/// The active habits under their headings. One whose group is gone or switched off shows under "Any time".
List<({String title, List<Habit> habits})> habitGroups(Iterable<Habit> all, Planner planner) {
  final named = plannerGroups(planner);
  final groups = <String, List<Habit>>{
    for (final w in planner.on('routines') ? habitWhens : const ['any']) habitWhenLabel[w]!: [],
    for (final x in named) x: [],
  };
  for (final h in latestOf(all)) {
    if (h.status != 'active') continue;
    final key = h.part != null && named.contains(h.part) ? h.part! : habitWhenLabel[h.when]!;
    (groups[key] ?? groups[habitWhenLabel['any']]!).add(h);
  }
  return [for (final g in groups.entries) (title: g.key, habits: g.value)];
}

// ------------------------------------------------------------------ stored form

/// null for a kind that is not here, or for anything unexpected.
Rec? decodeLife(Json v, int version) => switch (v['type']) {
      'habit' => Habit.valid(v) ? Habit(v) : null,
      'habitTick' => HabitTick.valid(v, version) ? HabitTick(v) : null,
      'portion' => Portion.valid(v) ? Portion(v) : null,
      'meal' => Meal.valid(v) ? Meal(v) : null,
      'grocery' => Grocery.valid(v) ? Grocery(v) : null,
      'mealPlan' => MealPlan.valid(v, version) ? MealPlan(v) : null,
      'sticky' => Sticky.valid(v) ? Sticky(v) : null,
      'labels' => LabelBook.valid(v) ? LabelBook(v) : null,
      'planner' => Planner.valid(v) ? Planner(v) : null,
      _ => decodeUsage(v, version),
    };
