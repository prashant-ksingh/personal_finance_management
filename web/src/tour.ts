// What is new, and what is left to set up (owner 2026-12-17, D10). Seen and hidden are kept per device.
// The phone has the same in app/lib/src/tour.dart.

/** Change it with every update that has something to show; everyone then sees the button once more. */
export const TOUR = '2026-12-17'
export const TOUR_STEPS: { title: string; text: string }[] = [
  { title: 'Your money, for any time', text: 'Finance shows any day, week, month or year, with income against expense. The same card is on Today.' },
  { title: 'Today, your way', text: 'Press Cards to choose what Today shows and in which order. Pin a sticky, or start a focus clock for one task.' },
  { title: 'Nothing is missed', text: 'Catch up lists what changed since you last looked. Press N to add anything. The phone reminds you in the morning and before something is due.' },
  { title: 'Your colours and views', text: 'Change look, in your profile, has an accent colour and a background. On Tasks, a set of filters can be kept under a name.' },
]

export interface Step { key: string; title: string; sub: string; done: boolean; go: 'profile' | 'home' | 'people' }
export const setupSteps = (b: { backup: boolean; linked: boolean; budget: boolean; person: boolean; spend: boolean }): Step[] => [
  { key: 'password', title: 'Board password', sub: 'Only you know it', done: true, go: 'profile' },
  { key: 'backup', title: 'Recovery key', sub: 'For the day you forget the password', done: b.backup, go: 'profile' },
  { key: 'link', title: 'Connect this board', sub: 'Then link your phone, both from the profile', done: b.linked, go: 'profile' },
  { key: 'budget', title: 'First monthly budget', sub: 'On Today, in Money left this month', done: b.budget, go: 'home' },
  { key: 'person', title: 'First person', sub: 'Someone you want to keep in touch with', done: b.person, go: 'people' },
  { key: 'spend', title: 'First spend', sub: 'What you paid, and if it was needed', done: b.spend, go: 'home' },
]

const get = (k: string) => localStorage.getItem(k)
export const keptTour = { seen: () => get('prfc.tour') === TOUR, see: () => localStorage.setItem('prfc.tour', TOUR) }
export const keptSetup = { hidden: () => get('prfc.setup') === 'hidden', hide: () => localStorage.setItem('prfc.setup', 'hidden') }
