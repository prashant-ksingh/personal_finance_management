import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/stickies.dart';
import 'package:prfc_app/src/widgets.dart';

void main() {
  final now = DateTime(2026, 12, 17, 9);

  test('order: his first, a new card keeps a place, unknown ones are dropped', () {
    expect(arrange(['a', 'b', 'c'], (order: ['c', 'gone', 'a'], hidden: [])), ['c', 'a', 'b']);
    expect(moveCard(['a', 'b'], 'b', -1), ['b', 'a']);
    expect(moveCard(['a', 'b'], 'b', 1), ['a', 'b']);
    for (final bad in [null, 'x', 'null', '{"order":5,"hidden":[1]}']) {
      expect((readPref(bad).order.length, readPref(bad).hidden.length), (0, 0));
    }
    final p = readPref(writePref((order: ['b'], hidden: ['a'])));
    expect((p.order.single, p.hidden.single), ('b', 'a'));
  });

  test('a sticky: pinned until taken down, and refused when broken', () {
    final s = Sticky.fresh(text: ' Gas ', colour: 'yellow', area: 'personal', now: now, id: 's');
    expect(s.text, 'Gas');
    final down = s.changed(now, down: true);
    expect(pinned([s, down]), isEmpty);
    expect(pinned([s, down, down.changed(now, down: false)]), hasLength(1));
    expect(() => Sticky.fresh(text: ' ', colour: 'yellow', area: 'personal', now: now, id: 's'), throwsArgumentError);
    for (final bad in <Map<String, Object?>>[{'text': ''}, {'text': 'x' * 281}, {'colour': 'pink'}, {'area': 'x'}, {'down': false}]) {
      expect(Sticky.valid({...s.m, ...bad}), isFalse);
    }
  });
}
