// Closes the board when the owner steps away: after a quiet spell, and at once
// when the page is hidden (screen locked, window minimised, another tab) or left.

export const IDLE_MS = 5 * 60_000;
const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

interface Watch {
  win: EventTarget;
  doc: EventTarget & { visibilityState: string };
  idleMs?: number;
}

/** Returns a function that stops watching. */
export function watchForLock(onLock: () => void, { win, doc, idleMs = IDLE_MS }: Watch): () => void {
  let timer = setTimeout(onLock, idleMs);
  const activity = () => {
    clearTimeout(timer);
    timer = setTimeout(onLock, idleMs);
  };
  const visibility = () => {
    if (doc.visibilityState === 'hidden') onLock();
  };

  for (const e of ACTIVITY) win.addEventListener(e, activity, { passive: true });
  win.addEventListener('pagehide', onLock);
  doc.addEventListener('visibilitychange', visibility);

  return () => {
    clearTimeout(timer);
    for (const e of ACTIVITY) win.removeEventListener(e, activity);
    win.removeEventListener('pagehide', onLock);
    doc.removeEventListener('visibilitychange', visibility);
  };
}
