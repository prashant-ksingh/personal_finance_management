// Pending (owner 2026-12-17, D23): money owed both ways and promises both ways, the same rules
// as web/src/pending.ts. Pure functions; a change is always a new version.

import 'board.dart';
import 'model.dart';
import 'tasks.dart';

final _day = RegExp(r'^\d{4}-\d{2}-\d{2}$');
bool _text(Object? v, int max) => v is String && v.isNotEmpty && v.length <= max;
bool _money(Object? v) => v is int && v > 0;

class Pending extends Rec {
  Pending(super.m);
  String get area => m['area'] as String;

  /// 'mine': the owner owes it or promised it. 'theirs': the other person does.
  String get side => m['side'] as String;
  String get title => m['title'] as String;

  /// Paise. Without it, it is a promise.
  int? get amount => m['amount'] as int?;
  int get paid => (m['paid'] as int?) ?? 0;
  String? get personId => m['personId'] as String?;
  String get day => m['day'] as String;
  String? get due => m['due'] as String?;
  String? get why => m['why'] as String?;
  String? get method => m['method'] as String?;
  String? get decisionId => m['decisionId'] as String?;
  String? get notes => m['notes'] as String?;

  /// open, done or dropped.
  String get status => m['status'] as String;

  int get left => (amount ?? 0) - paid;
  String get kindWords => amount != null ? (side == 'mine' ? 'I owe' : 'Owed to me') : (side == 'mine' ? 'I promised' : 'Promised to me');
  bool lateOn(String today) => status == 'open' && due != null && due!.compareTo(today) < 0;

  static bool valid(Json v) {
    bool opt(String k, int max) => v[k] == null || _text(v[k], max);
    return areas.contains(v['area']) && (v['side'] == 'mine' || v['side'] == 'theirs') &&
        _text(v['title'], 200) && (v['title'] as String).trim().isNotEmpty &&
        (v['amount'] == null || _money(v['amount'])) &&
        (v['paid'] == null || (_money(v['paid']) && v['amount'] != null && (v['paid'] as int) <= (v['amount'] as int))) &&
        opt('personId', 100) && opt('decisionId', 100) && opt('why', maxWhy) && opt('notes', maxText) &&
        v['day'] is String && _day.hasMatch(v['day'] as String) &&
        (v['due'] == null || (v['due'] is String && _day.hasMatch(v['due'] as String))) &&
        (v['method'] == null || methods.contains(v['method'])) &&
        const ['open', 'done', 'dropped'].contains(v['status']);
  }

  static Json _fields({required String area, required String side, required String title, required String day, int? amount, int paid = 0, String? personId, String? due, String? why, String? method, String? decisionId, String? notes}) {
    String? some(String? s) => s == null || s.trim().isEmpty ? null : s.trim();
    final t = title.trim();
    if (t.isEmpty || t.length > 200) throw ArgumentError('Write what it is, in under 200 letters.');
    if (!_day.hasMatch(day)) throw ArgumentError('Pick the day it was given or promised.');
    if (amount != null && amount <= 0) throw ArgumentError('The amount must be more than zero.');
    if (paid > (amount ?? 0)) throw ArgumentError('More was already paid than this amount.');
    if ((some(why)?.length ?? 0) > maxWhy || (some(notes)?.length ?? 0) > maxText) throw ArgumentError('That is too long.');
    return {
      'area': area, 'side': side, 'title': t, 'day': day, 'amount': amount, 'personId': some(personId), 'due': some(due), 'why': some(why),
      'method': amount == null ? null : some(method), 'decisionId': some(decisionId), 'notes': some(notes),
    };
  }

  static Pending fresh({required DateTime now, required String id, required String area, required String side, required String title, required String day, int? amount, String? personId, String? due, String? why, String? method, String? decisionId, String? notes}) {
    final f = _fields(area: area, side: side, title: title, day: day, amount: amount, personId: personId, due: due, why: why, method: method, decisionId: decisionId, notes: notes)..removeWhere((_, v) => v == null);
    return Pending({'type': 'pending', 'id': id, 'version': 1, 'created': isoOf(now), ...f, 'status': 'open'});
  }

  /// A new version with these fields; an empty one is cleared.
  Pending edited(DateTime now, {required String area, required String side, required String title, required String day, int? amount, String? personId, String? due, String? why, String? method, String? decisionId, String? notes}) =>
      Pending(bump(now, _fields(area: area, side: side, title: title, day: day, amount: amount, paid: paid, personId: personId, due: due, why: why, method: method, decisionId: decisionId, notes: notes)));

  Pending withStatus(String status, DateTime now) => Pending(bump(now, {'status': status}));

  /// A part or the whole of it is paid; it is settled when nothing is left.
  Pending paidBack(int value, DateTime now) {
    if (status != 'open' || amount == null) throw ArgumentError('Nothing is owed here.');
    if (value <= 0) throw ArgumentError('Write the amount in rupees.');
    if (value > left) throw ArgumentError('That is more than what is left.');
    return Pending(bump(now, {'paid': paid + value, 'status': value == left ? 'done' : 'open'}));
  }

  /// The Finance entry for a payment. Money got always names a person, so without one there is none.
  Entry? paymentEntry(int value, String? method, DateTime now, String id) {
    if (side == 'theirs' && personId == null) return null;
    final e = newEntry(area: area, kind: side == 'mine' ? 'spend' : 'received', text: title, now: now, id: id, amount: value, category: side == 'mine' ? 'other' : null, personId: personId);
    return Entry.fromJson({...e.toJson(), 'why': side == 'mine' ? 'Paying back what I owed' : 'Paid back to me', 'method': ?method}, id, 1);
  }
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// The words he can send himself; nothing is sent from here.
String askWords(Pending p, String name) {
  final what = p.amount == null ? '"${p.title}"' : '${formatRupees(p.left)} (${p.title})';
  final due = p.due == null ? '' : ', due ${int.parse(p.due!.substring(8))} ${_months[int.parse(p.due!.substring(5, 7)) - 1]}';
  return 'Hi $name, a reminder about $what$due. When can you do it?';
}

int _byDue(String? a, String? b) => (a ?? '9').compareTo(b ?? '9');

/// Open ones: late first, then the soonest due, then those without a date.
List<Pending> openPending(Iterable<Pending> all) => latestOf(all).where((p) => p.status == 'open').toList()
  ..sort((a, b) {
    final d = _byDue(a.due, b.due);
    return d != 0 ? d : (a.day != b.day ? a.day.compareTo(b.day) : a.id.compareTo(b.id));
  });

List<Pending> closedPending(Iterable<Pending> all) => latestOf(all).where((p) => p.status != 'open').toList()..sort((a, b) => b.created.compareTo(a.created));

/// Personal tasks still to do; work tasks stay on the tasks board.
List<Entry> pendingTasks(Iterable<Entry> latest) => latest.where((e) => e.kind == 'task' && e.area != 'professional' && openStatuses.contains(taskStatus(e))).toList()
  ..sort((a, b) {
    final d = _byDue(a.due, b.due);
    return d != 0 ? d : a.created.compareTo(b.created);
  });

/// Paise still owed, each way.
({int mine, int theirs}) owed(Iterable<Pending> all) {
  final open = openPending(all);
  int sum(String s) => open.where((p) => p.side == s).fold(0, (n, p) => n + p.left);
  return (mine: sum('mine'), theirs: sum('theirs'));
}
