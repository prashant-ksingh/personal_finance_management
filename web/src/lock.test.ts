import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LOCK_CHOICES, lockChoiceLabel, lockMinutes, watchForLock } from './lock';

let win: EventTarget;
let doc: EventTarget & { visibilityState: string };

beforeEach(() => {
  vi.useFakeTimers();
  win = new EventTarget();
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
});
afterEach(() => vi.useRealTimers());

const hide = () => {
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
};
const show = () => {
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
};

test('locks after the idle time with no activity', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 1000 });
  vi.advanceTimersByTime(999);
  expect(onLock).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(onLock).toHaveBeenCalledOnce();
});

test('activity restarts the idle time', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 1000 });
  vi.advanceTimersByTime(800);
  win.dispatchEvent(new Event('keydown'));
  vi.advanceTimersByTime(800);
  expect(onLock).not.toHaveBeenCalled();
  vi.advanceTimersByTime(200);
  expect(onLock).toHaveBeenCalledOnce();
});

test('switching away does not lock at once: the chosen time counts, like a screen lock', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 60_000 });
  hide();
  expect(onLock).not.toHaveBeenCalled();
  vi.advanceTimersByTime(30_000);
  show();
  expect(onLock).not.toHaveBeenCalled();
});

test('coming back after the chosen time locks, even if the timer was held up while hidden', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 60_000 });
  hide();
  vi.setSystemTime(Date.now() + 61_000); // the clock moved on; the timer did not run
  show();
  expect(onLock).toHaveBeenCalledOnce();
});

test('0 minutes: locks at once when the page is hidden (screen lock, minimise, other tab)', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 0 });
  vi.advanceTimersByTime(10 * 60_000);
  expect(onLock).not.toHaveBeenCalled(); // not while in use
  hide();
  expect(onLock).toHaveBeenCalledOnce();
});

test('never: no idle lock and no lock on hiding', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: null });
  vi.advanceTimersByTime(24 * 60 * 60_000);
  hide();
  show();
  expect(onLock).not.toHaveBeenCalled();
});

test('locks when the page is left, whatever the setting', () => {
  for (const idleMs of [0, 60_000, null]) {
    const onLock = vi.fn();
    watchForLock(onLock, { win, doc, idleMs });
    win.dispatchEvent(new Event('pagehide'));
    expect(onLock).toHaveBeenCalledOnce();
  }
});

test('stopping the watch removes every trigger', () => {
  const onLock = vi.fn();
  const stop = watchForLock(onLock, { win, doc, idleMs: 1000 });
  stop();
  vi.advanceTimersByTime(5000);
  hide();
  show();
  win.dispatchEvent(new Event('pagehide'));
  expect(onLock).not.toHaveBeenCalled();
});

test('the choices are the owner\'s list, 5 minutes by default, and anything else reads as 5', () => {
  expect(LOCK_CHOICES).toEqual([0, 3, 5, 10, 15, 30, 60, null]);
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  expect(lockMinutes.get(store)).toBe(5);
  lockMinutes.set(30, store);
  expect(lockMinutes.get(store)).toBe(30);
  lockMinutes.set(null, store);
  expect(lockMinutes.get(store)).toBeNull();
  kept.set('prfc.lockMinutes', '7');
  expect(lockMinutes.get(store)).toBe(5);
  kept.set('prfc.lockMinutes', 'junk');
  expect(lockMinutes.get(store)).toBe(5);
  expect(LOCK_CHOICES.map(lockChoiceLabel)).toEqual([
    'At once when I leave', '3 minutes', '5 minutes', '10 minutes', '15 minutes', '30 minutes', '1 hour', 'Never',
  ]);
});

test('5 minutes: no lock before 5:00; use at 4:59 gives a fresh 5 minutes (owner, 2026-12-17)', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 5 * 60_000 });
  vi.advanceTimersByTime(4 * 60_000 + 59_000); // 4:59
  expect(onLock).not.toHaveBeenCalled();
  win.dispatchEvent(new Event('pointermove')); // the mouse moves at 4:59
  vi.advanceTimersByTime(4 * 60_000 + 59_000); // 9:58, 4:59 after that move
  expect(onLock).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000); // 5:00 after the last use
  expect(onLock).toHaveBeenCalledOnce();
});

test('every kind of use counts: mouse, keys, wheel, scrolling, touch', () => {
  for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart']) {
    const onLock = vi.fn();
    const stop = watchForLock(onLock, { win, doc, idleMs: 1000 });
    vi.advanceTimersByTime(900);
    win.dispatchEvent(new Event(e));
    vi.advanceTimersByTime(900);
    expect(onLock, e).not.toHaveBeenCalled();
    stop();
  }
});

test('back from another window at 4:59: not locked, and use then gives a fresh 5 minutes', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 5 * 60_000 });
  hide();
  vi.advanceTimersByTime(4 * 60_000 + 59_000);
  show();
  win.dispatchEvent(new Event('keydown'));
  vi.advanceTimersByTime(4 * 60_000 + 59_000);
  expect(onLock).not.toHaveBeenCalled();
});
