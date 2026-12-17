import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/board.dart';

final now = DateTime(2026, 12, 15, 10, 0);
var n = 0;
String id() => '00000000-0000-4000-8000-${(++n).toString().padLeft(12, '0')}';

Entry spend(int paise, String category, {String day = '2026-12-15'}) =>
    newEntry(area: 'personal', kind: 'spend', text: 'x', now: now, id: id(), amount: paise, category: category, day: day);

void main() {
  test('a spend put right is a new version; the reason and method are kept by every later edit, and can be cleared', () {
    final now = DateTime.utc(2026, 12, 17, 4);
    final e = newEntry(area: 'personal', kind: 'spend', text: 'rent', now: now, id: 's1', amount: 150000, category: 'family', personId: 'p1');
    final a = e.editMoney(now, why: ' late rent ', method: 'upi', amount: 160000);
    expect((a.version, a.why, a.method, a.amount, a.personId), (2, 'late rent', 'upi', 160000, 'p1'));
    expect(Entry.fromJson(jsonDecode(utf8.decode(encode(a))) as Map<String, Object?>, 's1', 2)!.why, 'late rent');
    expect(a.next(now, necessary: true).why, 'late rent', reason: 'the evening review must not drop it');
    final b = a.editMoney(now, why: '', method: '', personId: '');
    expect((b.why, b.method, b.personId), (null, null, null));
    expect(() => e.editMoney(now, amount: 0), throwsArgumentError);
    expect(() => e.editMoney(now, why: 'x' * 501), throwsArgumentError);
    expect(Entry.fromJson({...a.toJson(), 'method': 'shells'}, 's1', 2), isNull);
  });

  group('records are the same as the website writes and reads', () {
    test('an entry written by the website opens on the phone, and the phone writes the same shape', () {
      final fromWeb = {
        'id': 'a1', 'version': 2, 'created': '2026-12-15T04:30:00.000Z', 'day': '2026-12-15',
        'area': 'both', 'kind': 'spend', 'text': 'Electricity', 'amount': 120050, 'category': 'bills', 'necessary': true,
      };
      final d = decode(utf8.encode(jsonEncode(fromWeb)), 'a1', 2);
      expect(d, isA<EntryRecord>());
      final e = (d as EntryRecord).entry;
      expect(e.amount, 120050);
      expect(jsonDecode(utf8.decode(encode(e))), fromWeb);
    });

    test('a record under the wrong id or version, or a broken one, is refused', () {
      final ok = {'id': 'a1', 'version': 1, 'created': 'x', 'day': '2026-12-15', 'area': 'both', 'kind': 'note', 'text': 't'};
      List<int> b(Map<String, Object?> m) => utf8.encode(jsonEncode(m));
      expect(decode(b(ok), 'a1', 1), isNotNull);
      expect(decode(b(ok), 'a2', 1), isNull);
      expect(decode(b(ok), 'a1', 2), isNull);
      expect(decode(b({...ok, 'area': 'secret'}), 'a1', 1), isNull);
      expect(decode(b({...ok, 'time': '25:00'}), 'a1', 1), isNull);
      expect(decode(b({...ok, 'amount': -5}), 'a1', 1), isNull);
      expect(decode(b({...ok, 'text': 'x' * 2001}), 'a1', 1), isNull);
      expect(decode([0xff, 0xfe], 'a1', 1), isNull);
    });

    test('limits are read; other record types are left alone', () {
      final l = {'type': 'limit', 'id': 'l1', 'version': 1, 'created': 'x', 'category': 'food', 'amount': 500000};
      expect(decode(utf8.encode(jsonEncode(l)), 'l1', 1), isA<LimitRecord>());
      final dec = {'type': 'decision', 'id': 'd1', 'version': 1};
      expect(decode(utf8.encode(jsonEncode(dec)), 'd1', 1), isNull);
    });

    test('new entries are checked like on the website', () {
      expect(() => newEntry(area: 'both', kind: 'note', text: '  ', now: now, id: id()), throwsArgumentError);
      expect(() => newEntry(area: 'both', kind: 'schedule', text: 'Gym', now: now, id: id()), throwsArgumentError);
      expect(() => newEntry(area: 'both', kind: 'spend', text: '', now: now, id: id(), amount: 0, category: 'food'), throwsArgumentError);
      final s = newEntry(area: 'professional', kind: 'schedule', text: ' Standup ', now: now, id: id(), time: '09:30');
      expect(s.text, 'Standup');
      expect(s.day, '2026-12-15');
      expect(s.amount, isNull);
    });
  });

  group('money', () {
    test('rupees are read and written the Indian way', () {
      expect(parseRupees('₹1,200.50'), 120050);
      expect(parseRupees('250'), 25000);
      expect(parseRupees('12.345'), isNull);
      expect(parseRupees('-5'), isNull);
      expect(parseRupees('ten'), isNull);
      expect(formatRupees(12000050), '₹1,20,000.50');
      expect(formatRupees(99900), '₹999');
      expect(formatRupees(1000000000), '₹1,00,00,000');
      expect(formatRupees(-5000), '−₹50');
    });

    test('money left is the newest budget minus this month\'s spends', () {
      final budget = newEntry(area: 'personal', kind: 'note', text: 'b', now: now, id: id());
      final b = Entry(id: budget.id, version: 1, created: budget.created, day: budget.day, area: 'personal', kind: 'budget', text: '', amount: 2000000);
      final m = moneyLeft([b, spend(50000, 'food'), spend(70000, 'food', day: '2026-11-30')], '2026-12');
      expect(m.budget, 2000000);
      expect(m.spent, 50000);
      expect(m.left, 1950000);
    });

    test('a spend over a category limit or the budget is named in words', () {
      final limit = Limit('l1', 1, '2026-12-01T00:00:00Z', 'food', 100000);
      final entries = [spend(80000, 'food')];
      expect(overLimits(entries, [limit], '2026-12', 'food', 10000), isEmpty);
      expect(overLimits(entries, [limit], '2026-12', 'food', 30000), ['Over the Food limit by ₹100.']);
      expect(overLimits(entries, [limit], '2026-12', 'transport', 30000), isEmpty);
    });
  });

  group('today and reminders', () {
    test('schedule in time order; the rest by area, newest first, newest version only', () {
      final a = newEntry(area: 'both', kind: 'schedule', text: 'Late', now: now, id: id(), time: '18:00');
      final b = newEntry(area: 'both', kind: 'schedule', text: 'Early', now: now, id: id(), time: '08:00');
      final t1 = newEntry(area: 'professional', kind: 'task', text: 'v1', now: now, id: 'same');
      final t2 = Entry(id: 'same', version: 2, created: '2026-12-15T05:00:00Z', day: '2026-12-15', area: 'professional', kind: 'task', text: 'v2');
      expect(scheduleFor([a, b], '2026-12-15').map((e) => e.text), ['Early', 'Late']);
      final cols = columns([a, b, t1, t2], '2026-12-15');
      expect(cols['professional']!.map((e) => e.text), ['v2']);
      expect(cols['both'], isEmpty);
    });

    test('reminders come 10 minutes before and at the time, only ahead, the same id each time', () {
      final s = newEntry(area: 'both', kind: 'schedule', text: 'Doctor', now: now, id: 'doc', time: '10:05');
      final later = newEntry(area: 'both', kind: 'schedule', text: 'Call', now: now, id: 'call', time: '15:00');
      final past = newEntry(area: 'both', kind: 'schedule', text: 'Gone', now: now, id: 'gone', time: '09:00');
      final far = newEntry(area: 'both', kind: 'schedule', text: 'Far', now: now, id: 'far', time: '09:00', day: '2027-01-30');
      final alerts = alertsFor([s, later, past, far], now);
      expect(alerts.map((a) => '${a.at.hour}:${a.at.minute} ${a.title}'), ['10:5 Now: 10:05', '14:50 In 10 minutes: 15:00', '15:0 Now: 15:00']);
      expect(alertsFor([s, later], now).map((a) => a.id), alerts.map((a) => a.id));
      expect(alerts.every((a) => a.onTime), isTrue, reason: 'a set time keeps its minute');
      expect(alerts.map((a) => a.id).toSet().length, 3);
    });
  });
}
