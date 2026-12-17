import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/colours.dart';
import 'package:prfc_app/src/tour.dart';
import 'package:prfc_app/src/ui/theme.dart';
import 'package:prfc_app/src/views.dart';

void main() {
  TaskView view(String name, {String area = 'all', String label = '', String status = 'all'}) => (name: name, area: area, label: label, priority: '', status: status);

  test('saved views: kept, replaced by the same name, at most eight, and a broken one is dropped', () {
    final one = addView(addView([], view(' Work today ', area: 'professional')), view('work TODAY', label: 'Site'));
    expect(one, [view('work TODAY', label: 'Site')]);
    expect(() => addView([], view('  ')), throwsArgumentError);
    expect(() => addView([for (var i = 0; i < 8; i++) view('v$i')], view('one more')), throwsArgumentError);
    expect(readViews(writeViews([view('ok'), view('bad', status: 'gone')])), [view('ok')]);
    expect([readViews(null), readViews('{'), readViews('{}')], [[], [], []]);
  });

  test('setup counts; the fingerprint is asked only where there is one', () {
    expect(setupSteps(fingerprint: null, budget: true, person: false, spend: true).where((s) => !s.done).single.key, 'person');
    expect(setupSteps(fingerprint: false, budget: true, person: true, spend: true).where((s) => !s.done).single.key, 'finger');
  });

  test('every accent and background can be read on every look', () {
    double contrast(a, b) {
      final l = [a.computeLuminance() as double, b.computeLuminance() as double]..sort();
      return (l[1] + 0.05) / (l[0] + 0.05);
    }

    for (final look in [Pal.light, Pal.peach, Pal.plum, Pal.black]) {
      expect(look.tinted('look', 'look').blue, look.blue);
      for (final a in accentLabel.keys) {
        for (final b in backLabel.keys) {
          final p = look.tinted(a, b);
          final why = '$a $b ${look.dark}';
          expect(contrast(p.blue, p.surface), greaterThanOrEqualTo(4.5), reason: why);
          expect(contrast(p.blue, p.bg), greaterThanOrEqualTo(4.5), reason: why);
          expect(contrast(p.onBlue, p.blue), greaterThanOrEqualTo(4.5), reason: why);
          expect(contrast(p.blueInk, p.blueSoft), greaterThanOrEqualTo(4.5), reason: why);
          expect(contrast(p.muted, p.bg), greaterThanOrEqualTo(4.5), reason: why);
          expect(contrast(p.muted, p.soft), greaterThanOrEqualTo(4.5), reason: why);
          expect(contrast(p.blue, p.soft), greaterThanOrEqualTo(4.5), reason: why);
        }
      }
    }
  });
}
