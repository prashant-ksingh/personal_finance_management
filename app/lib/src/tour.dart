// What is new, and what is left to set up (owner 2026-12-17, D10). The same as web/src/tour.ts, with
// the phone's own steps. Seen and hidden are kept on this phone.

import 'parts.dart';

/// Change it with every update that has something to show; the button then comes back once.
const tour = '2026-12-17';
const tourSteps = [
  ('Your money, for any time', 'Finance shows any day, week, month or year, with income against expense. The same card is on Today.'),
  ('Today, your way', 'Tap Cards to choose what Today shows and in which order. Pin a sticky, or start a focus clock for one task.'),
  ('Nothing is missed', 'Catch up lists what changed since you last looked. Reminders come in the morning, before something is due, and on Sunday.'),
  ('Your colours and views', 'Your profile has an accent colour and a background. On the tasks board, a set of filters can be kept under a name.'),
];

typedef SetupStep = ({String key, String title, String sub, bool done});
List<SetupStep> setupSteps({required bool? fingerprint, required bool budget, required bool person, required bool spend}) => [
      (key: 'link', title: 'Phone linked', sub: 'To your board on the website', done: true),
      if (fingerprint != null) (key: 'finger', title: 'Fingerprint', sub: 'Open the board without typing', done: fingerprint),
      (key: 'budget', title: 'First monthly budget', sub: 'On Finance, Set budget', done: budget),
      if (showPeople) (key: 'person', title: 'First person', sub: 'Someone you want to keep in touch with', done: person),
      (key: 'spend', title: 'First spend', sub: 'What you paid, and if it was needed', done: spend),
    ];
