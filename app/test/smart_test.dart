import 'package:flutter_test/flutter_test.dart';
import 'package:prfc_app/src/smart.dart';

void main() {
  test('a number is a spend, with the category from the words', () {
    final g = parseSmart('250 chai');
    expect([g.kind, g.amount, g.category, g.text], ['spend', 25000, 'food', 'chai']);
    expect(parseSmart('₹1,200.50 uber to office').amount, 120050);
    expect(parseSmart('rs 90 auto').category, 'transport');
    expect(parseSmart('400 something').category, 'other');
  });
  test('a time is a schedule item; tomorrow is noticed', () {
    final g = parseSmart('6pm gym');
    expect([g.kind, g.time, g.tomorrow], ['schedule', '18:00', false]);
    expect(parseSmart('dentist 9:30 tomorrow').time, '09:30');
    expect(parseSmart('dentist 9:30 tomorrow').tomorrow, isTrue);
    expect(parseSmart('12am backup').time, '00:00');
  });
  test('a verb first is a task; anything else is a note', () {
    expect(parseSmart('call bank about the card').kind, 'task');
    expect(parseSmart('Nice idea for the flat').kind, 'note');
    expect(parseSmart('').kind, isNull);
  });
  test('a person named in a spend is picked', () {
    final g = parseSmart('1500 to Ravi for rent', people: {'p1': 'Ravi', 'p2': 'Anita'});
    expect([g.kind, g.personId], ['spend', 'p1']);
    expect(parseSmart('call Ravi', people: {'p1': 'Ravi'}).personId, isNull);
  });
}
