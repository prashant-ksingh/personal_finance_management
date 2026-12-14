import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { watchForLock } from './lock';

let win: EventTarget;
let doc: EventTarget & { visibilityState: string };

beforeEach(() => {
  vi.useFakeTimers();
  win = new EventTarget();
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
});
afterEach(() => vi.useRealTimers());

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

test('locks at once when the page is hidden (screen lock, minimise, other tab)', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 60_000 });
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(onLock).toHaveBeenCalledOnce();
});

test('locks when the page is left', () => {
  const onLock = vi.fn();
  watchForLock(onLock, { win, doc, idleMs: 60_000 });
  win.dispatchEvent(new Event('pagehide'));
  expect(onLock).toHaveBeenCalledOnce();
});

test('stopping the watch removes every trigger', () => {
  const onLock = vi.fn();
  const stop = watchForLock(onLock, { win, doc, idleMs: 1000 });
  stop();
  vi.advanceTimersByTime(5000);
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('pagehide'));
  expect(onLock).not.toHaveBeenCalled();
});
