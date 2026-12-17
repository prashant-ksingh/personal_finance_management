// Screen time: the same cases as the website (web/src/usage-cases.json), and how Android's list of
// opened and left apps becomes days.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/model.dart';
import 'package:prfc_app/src/usage.dart';

void main() {
  final now = DateTime(2026, 12, 17, 10);
  final cases = jsonDecode(File('../web/src/usage-cases.json').readAsStringSync()) as Json;
  final today = cases['today'] as String;
  var n = 0;
  final all = [
    for (final u in (cases['usage'] as List).cast<Json>())
      Usage({
        'type': 'usage', 'id': 'u${n++}', 'version': 1, 'created': u['later'] == true ? '2026-12-18T00:00:00.000Z' : '2026-12-17T00:00:00.000Z', 'phone': u['phone'], 'day': u['day'], 'minutes': u['minutes'],
        if (u['pickups'] != null) 'pickups': u['pickups'], 'apps': [for (final a in (u['apps'] as List).cast<List>()) {'app': a[0], 'name': a[1], 'minutes': a[2]}],
      }),
  ];
  UsageLimit limit(List<String> apps, int? minutes, [String name = 'x']) => UsageLimit.fresh(name: name, apps: [for (final a in apps) (app: a, name: a)], minutes: minutes, now: now, id: 'l');
  Matcher says(String words) => throwsA(isA<ArgumentError>().having((e) => '${e.message}', 'message', contains(words)));

  test('the week and the limits: the same answers as the website', () {
    final days = usageDays(all), w = usageWeek(days, today), want = cases['week'] as Json;
    expect([for (final d in w.days) [d.day, d.minutes]], want['days']);
    expect([w.average, w.before, w.change, w.pickups], [want['average'], want['before'], want['change'], want['pickups']]);
    expect([for (final a in w.apps) [a.app, a.minutes]], want['apps']);
    final day = days.firstWhere((d) => d.day == '2026-12-16');
    for (final c in (cases['limits'] as List).cast<Json>()) {
      final l = limit((c['apps'] as List).cast<String>(), c['minutes'] as int), d = limitDay(l, day), k = limitWeek(l, days, today);
      expect([d.used, d.state, d.words, k.over, k.read], [c['used'], c['state'], c['words'], c['over'], c['read']], reason: '${c['name']}');
    }
    for (final s in (cases['spent'] as List).cast<List>()) {
      expect(spent(s[0] as int), s[1]);
    }
    expect([changeWords(-48), changeWords(5), changeWords(0), changeWords(null)], ['48% less than the week before', '5% more than the week before', 'The same as the week before', '']);
  });

  test('a limit is checked, changed and taken off', () {
    expect(() => limit([], 60, ' '), says('Name the limit'));
    for (final m in [0, 1441, null]) {
      expect(() => limit([], m), says('1 to 1,440'));
    }
    final l = limit(['insta'], 60), more = l.changed(now, name: 'Social', apps: l.apps, minutes: 90);
    expect([for (final x in activeLimits([l, more])) (x.name, x.minutes, x.version)], [('Social', 90, 2)]);
    expect(activeLimits([l, more, more.takenOff(now)]), isEmpty);
  });

  test('only sound records are read back', () {
    Rec? read(Json m) => decodeOther(jsonDecode(jsonEncode(m)) as Json, m['id'] as String, m['version'] as int);
    final setup = PhoneSetup.fresh('a', now, 'p').changed(now, screenTime: true, health: ['heart', 'steps']);
    expect(setup.health, ['steps', 'heart']);
    for (final r in [all[1], limit(['a'], 5), setup]) {
      expect(read(r.m)?.m, r.m);
    }
    for (final bad in <Json>[{'minutes': -1}, {'minutes': 1501}, {'day': 'x'}, {'apps': 'x'}, {'apps': [{'app': 'a', 'name': 'A', 'minutes': 0}]}, {'apps': [null]}, {'pickups': 1.5}, {'phone': ''}]) {
      expect(read({...all[1].m, ...bad}), isNull, reason: '$bad');
    }
    expect(read({...limit(['a'], 5).m, 'minutes': 0}), isNull);
    expect(read({...setup.m, 'health': ['sms']}), isNull);
  });

  group('from Android\'s list', () {
    DateTime t(int day, int h, [int m = 0]) => DateTime(2026, 12, day, h, m);
    UseEvent open(String a, DateTime at) => (kind: UseKind.opened, app: a, at: at);
    UseEvent left(String a, DateTime at) => (kind: UseKind.left, app: a, at: at);
    UseEvent off(DateTime at) => (kind: UseKind.screenOff, app: '', at: at);
    UseEvent unlocked(DateTime at) => (kind: UseKind.unlocked, app: '', at: at);
    List<String> days(List<UseEvent> e, {DateTime? from, DateTime? until}) => [
          for (final d in usageFromEvents(e, from: from ?? t(16, 0), until: until ?? t(17, 10), names: {'insta': 'Instagram'}, skip: {'home'}))
            '${d.day.substring(8)}: ${d.minutes} min, ${d.pickups} unlocks${[for (final a in d.apps) ', ${a.name} ${a.minutes}'].join()}',
        ];
    final before = off(t(15, 23));

    test('opened to left counts; the home screen and a dark screen do not', () {
      expect(
        days([before, unlocked(t(16, 9)), open('home', t(16, 9)), open('insta', t(16, 9, 10)), left('insta', t(16, 9, 40)), open('maps', t(16, 9, 40)), off(t(16, 9, 55)), open('home', t(16, 11)), off(t(16, 12))]),
        ['16: 45 min, 1 unlocks, Instagram 30, maps 15', '17: 0 min, 0 unlocks'],
      );
    });

    test('two screens of one app are one stretch; the next app ends the one before', () {
      // B opens before A says it left, as newer Android does.
      expect(days([before, open('insta', t(16, 9)), left('insta', t(16, 9, 10)), open('insta', t(16, 9, 10)), open('maps', t(16, 9, 30)), left('insta', t(16, 9, 30)), off(t(16, 10))]).first, '16: 60 min, 0 unlocks, Instagram 30, maps 30');
    });

    test('over midnight it is shared between the days, and what is open now counts up to now', () {
      expect(days([before, open('insta', t(16, 23, 30)), off(t(17, 0, 20)), open('maps', t(17, 9, 45))]), ['16: 30 min, 0 unlocks, Instagram 30', '17: 35 min, 0 unlocks, Instagram 20, maps 15']);
    });

    test('a day Android no longer has in full is left out; no events, no days', () {
      expect(days([open('insta', t(16, 15)), off(t(16, 16))]), ['17: 0 min, 0 unlocks']);
      expect(days([]), isEmpty);
    });

    test('a few seconds are in the total but not in the list; 30 apps are kept at most', () {
      final many = [before, for (var i = 0; i < 40; i++) ...[open('app$i', t(16, 1).add(Duration(minutes: 3 * i))), left('app$i', t(16, 1).add(Duration(minutes: 3 * i, seconds: i == 0 ? 20 : 60 + i)))]];
      final d = usageFromEvents(many, from: t(16, 0), until: t(17, 0)).single;
      expect(d.apps, hasLength(39));
      final u = Usage.fresh(d, 'a', now, 'id');
      expect(u.apps, hasLength(30));
      expect(Usage.valid(jsonDecode(jsonEncode(u.m)) as Json, 1), isTrue);
    });
  });
}
