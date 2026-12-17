// Focus (owner 2026-12-17, D7): one task, one clock. Kept on this device only: the task's id and
// when it began, so a reload does not lose it. The phone has the same in app/lib/src/focus.dart.

export const FOCUS_MINUTES = [10, 25, 50] as const
export interface Focus { taskId: string; start: string; minutes: number }

export function readFocus(text: string | null): Focus | null {
  try {
    const v = JSON.parse(text ?? 'null') as Partial<Focus> | null
    return v && typeof v.taskId === 'string' && typeof v.start === 'string' && !Number.isNaN(Date.parse(v.start)) && typeof v.minutes === 'number' && v.minutes >= 1 && v.minutes <= 600 ? { taskId: v.taskId, start: v.start, minutes: v.minutes } : null
  } catch {
    return null
  }
}
/** Seconds left; 0 when the time is up. */
export const secondsLeft = (f: Focus, now: Date) => Math.max(0, Math.ceil((Date.parse(f.start) + f.minutes * 60_000 - now.getTime()) / 1000))
export const clockWords = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const KEY = 'prfc.focus'
export const keptFocus = {
  get: () => readFocus(localStorage.getItem(KEY)),
  set: (f: Focus | null) => localStorage.setItem(KEY, JSON.stringify(f)),
}
