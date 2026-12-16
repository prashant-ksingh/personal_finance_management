// The greeting on Today and the line under it, fitting the hour (owner, 2026-12-17). The same lists
// and the same choice as the website (web/src/greetings-list.json, greetings.ts); a test compares.

import 'board.dart' show localDay;
import 'model.dart';

typedef Band = ({String band, int from, List<String> greetings, List<String> lines});

/// [Band.from] is the first hour; a band lasts until the next one starts. `{name}` becomes
/// ", Prashant" on some days and nothing on others.
const List<Band> greetings = [
  (
    band: 'late night',
    from: 0,
    greetings: [
      'Hi night owl{name}',
      'Still up{name}?',
      'Burning the midnight oil{name}',
      'Quiet hours{name}',
      'The night shift is yours{name}',
      'Up past midnight{name}?',
      'Hello from the small hours{name}',
    ],
    lines: [
      'Big plans keep till morning. Sleep is part of the work.',
      'Write it down, then let it go until morning.',
      'The list will still be here tomorrow. You need the rest.',
      'One last note, then lights out.',
      'Good ideas come at night. Good decisions come after sleep.',
      "Nothing on this board is worth more than a good night's sleep.",
      'Tomorrow starts better with the screen off now.',
      'Put the thought here so your head can be quiet.',
      'You have done enough for one day.',
    ],
  ),
  (
    band: 'early morning',
    from: 5,
    greetings: [
      'Good morning{name}',
      'Up before the rush{name}',
      'Early start{name}',
      'Hello, early bird{name}',
      'A fresh day{name}',
      'Ahead of the day{name}',
      'Rise and shine{name}',
    ],
    lines: [
      'The quiet hour is the best hour. Use it well.',
      'Water first, then the plan.',
      'A short walk now pays you back all day.',
      'Choose the one big thing before the phone starts ringing.',
      'Well begun is half done.',
      'No messages yet. Just you and the plan.',
      'Ten calm minutes now save an hour later.',
      'Start early, go steady, finish strong.',
      'The day is still empty. Fill it on purpose.',
    ],
  ),
  (
    band: 'morning',
    from: 8,
    greetings: [
      'Good morning{name}',
      'Hello{name}',
      'Good to see you{name}',
      'Ready when you are{name}',
      'A clean page{name}',
      'Morning{name}',
      "Let's make it count{name}",
    ],
    lines: [
      'Coffee first, then the one thing that matters most.',
      'Clear head, clear list. Start with the hardest task.',
      'Do the hard one now. The rest will feel easy.',
      'Three finished tasks beat ten half-done ones.',
      'What would make today a good day? Start there.',
      'Your best hours are right now. Guard them.',
      'Small steps, taken early, add up.',
      'Make the call you have been putting off.',
      'Plan the money before the day spends it for you.',
    ],
  ),
  (
    band: 'afternoon',
    from: 12,
    greetings: [
      'Good afternoon{name}',
      'Hello again{name}',
      'Good going{name}',
      'Nice to have you back{name}',
      'Into the second half{name}',
      'Keep it up{name}',
      'Still on it{name}?',
    ],
    lines: [
      'Halfway there. One task closed now beats three started.',
      'Finish one thing before you open another.',
      'Slow hour? Pick the smallest task and tick it off.',
      'Stand up, stretch, then take the next one.',
      'A quick look at the budget now saves a surprise later.',
      'Clear two small things and the evening is yours.',
      'Calm and regular beats fast.',
      'If it takes two minutes, do it now.',
      'There is plenty of day left. Spend it well.',
    ],
  ),
  (
    band: 'evening',
    from: 17,
    greetings: [
      'Good evening{name}',
      'Welcome back{name}',
      'Good work today{name}',
      'The evening is yours{name}',
      'Nearly done{name}',
      'Hello again{name}',
      'Winding down{name}?',
    ],
    lines: [
      'Work can wait. The people around you should not.',
      "Log today's spends while you still remember them.",
      'Call someone you have been meaning to call.',
      'A walk now will do more than another hour of work.',
      'Count what you finished, not what is left.',
      'One loose end tied up now is one less for tomorrow.',
      'Good days end on purpose. Start closing this one.',
      'Dinner first. The list is patient.',
      'You showed up today. That counts.',
    ],
  ),
  (
    band: 'night',
    from: 21,
    greetings: [
      'Good evening{name}',
      'Time to wrap up{name}',
      'Well done today{name}',
      'The day is nearly done{name}',
      'One last look{name}?',
      'Slow down now{name}',
      'Lights low{name}',
    ],
    lines: [
      'Time for the evening review. A few minutes, then rest.',
      'Close the day, plan tomorrow, sleep well.',
      "Pick tomorrow's first task now and wake up ready.",
      'What went well today? Write that down too.',
      "Whatever is left can go on tomorrow's list.",
      "Check today's spends, then put the phone away.",
      'An early night is a head start.',
      'You did what you could today. That is enough.',
      'Plan tomorrow tonight, and the morning will be easy.',
    ],
  ),
];

/// Turns over by the number of the day, not by chance: the same all through a band, another one
/// the next day.
({String title, String line}) greet(DateTime now, String name) {
  final at = greetings.lastIndexWhere((b) => b.from <= now.hour);
  final band = greetings[at];
  final turn = dayNumber(localDay(now)) + at;
  final first = name.trim().split(RegExp(r'\s+')).first;
  final shown = first.isNotEmpty && turn.isEven ? ', $first' : '';
  return (
    title: band.greetings[turn % band.greetings.length].replaceFirst('{name}', shown),
    line: band.lines[turn % band.lines.length],
  );
}
