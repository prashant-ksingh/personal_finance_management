// Closes the board when the owner steps away, like a computer's screen lock: after the chosen
// time without use (time with the page hidden counts too), at once on hiding if the owner
// chose 0 minutes, and always when the page is left. The time is set per device in Profile.

/** Minutes before the board locks; null = never. The owner's list (2026-12-17). */
export const LOCK_CHOICES = [0, 3, 5, 10, 15, 30, 60, null] as const;
export type LockChoice = (typeof LOCK_CHOICES)[number];
export const DEFAULT_LOCK_MINUTES: LockChoice = 5;
export const IDLE_MS = DEFAULT_LOCK_MINUTES * 60_000;
const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'] as const;

export function lockChoiceLabel(m: LockChoice): string {
  if (m === null) return 'Never';
  if (m === 0) return 'At once when I leave';
  if (m === 60) return '1 hour';
  return `${m} minutes`;
}

/** Kept on this device only (a setting of the browser, not a record of the board). */
type Kept = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'prfc.lockMinutes';
export const lockMinutes = {
  get(store: Kept = localStorage): LockChoice {
    const v = store.getItem(KEY);
    if (v === 'never') return null;
    const n = Number(v);
    return v !== null && v !== '' && (LOCK_CHOICES as readonly (number | null)[]).includes(n) ? (n as LockChoice) : DEFAULT_LOCK_MINUTES;
  },
  set(m: LockChoice, store: Kept = localStorage) {
    store.setItem(KEY, m === null ? 'never' : String(m));
  },
};

interface Watch {
  win: EventTarget;
  doc: EventTarget & { visibilityState: string };
  /** Milliseconds without use before locking; 0 = lock as soon as the page is hidden; null = never. */
  idleMs?: number | null;
}

/** Returns a function that stops watching. */
export function watchForLock(onLock: () => void, { win, doc, idleMs = IDLE_MS }: Watch): () => void {
  let last = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timed = idleMs !== null && idleMs > 0;
  const arm = () => {
    clearTimeout(timer);
    if (timed) timer = setTimeout(onLock, idleMs);
  };
  const activity = () => {
    last = Date.now();
    arm();
  };
  const visibility = () => {
    if (idleMs === null) return;
    if (doc.visibilityState === 'hidden') {
      if (idleMs === 0) onLock();
    } else if (Date.now() - last >= idleMs) {
      // Timers can be held up while a page is hidden; the clock is what counts.
      onLock();
    }
  };

  arm();
  // Capture, so scrolling inside a panel counts too (scroll does not bubble).
  for (const e of ACTIVITY) win.addEventListener(e, activity, { passive: true, capture: true });
  win.addEventListener('pagehide', onLock);
  doc.addEventListener('visibilitychange', visibility);

  return () => {
    clearTimeout(timer);
    for (const e of ACTIVITY) win.removeEventListener(e, activity, { capture: true });
    win.removeEventListener('pagehide', onLock);
    doc.removeEventListener('visibilitychange', visibility);
  };
}
