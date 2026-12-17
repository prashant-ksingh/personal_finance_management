// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { BACK_TINTS, coloursOver, NO_COLOURS, readColours, TINTS } from './colours'
import { StartButtons } from './screens/Tour'
import { SavedViews } from './screens/Views'
import { setupSteps, TOUR_STEPS } from './tour'
import { addView, readViews, type TaskView } from './views'

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
})
afterEach(cleanup)
const view = (name: string, more: Partial<TaskView> = {}): TaskView => ({ name, area: 'all', label: '', priority: '', status: 'all', ...more })

test('saved views: kept, replaced by the same name, at most eight, and a broken one is dropped', () => {
  const two = addView(addView([], view(' Work today ', { area: 'professional' })), view('work TODAY', { label: 'Site' }))
  expect(two).toEqual([view('work TODAY', { label: 'Site' })])
  expect(() => addView([], view('  '))).toThrow('Give the view a name.')
  expect(() => addView(Array.from({ length: 8 }, (_, i) => view(`v${i}`)), view('one more'))).toThrow('At most 8')
  expect(readViews(JSON.stringify([view('ok'), { name: 'x' }, view('bad', { status: 'gone' }), null]))).toEqual([view('ok')])
  expect([readViews(null), readViews('{'), readViews('{}')]).toEqual([[], [], []])
})

test('the view of now is saved under a name, picked, and taken away', () => {
  const onPick = vi.fn()
  const now = { area: 'professional', label: 'Site', priority: 'high', status: 'todo' }
  render(<SavedViews now={now} plain={false} onPick={onPick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Save this view' }))
  fireEvent.change(screen.getByLabelText('Name of the view'), { target: { value: 'Site work' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  fireEvent.click(screen.getByRole('button', { name: 'Site work' }))
  expect(onPick).toHaveBeenCalledWith({ ...now, name: 'Site work' })
  fireEvent.click(screen.getByRole('button', { name: 'Take away the view Site work' }))
  expect(screen.queryByRole('button', { name: 'Site work' })).toBeNull()
})

test("what's new runs to Done once; the setup list counts and leads on", () => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  const onGo = vi.fn()
  const steps = setupSteps({ backup: false, linked: true, budget: true, person: false, spend: true })
  const page = () => render(<StartButtons steps={steps} onGo={onGo} />)
  page()
  fireEvent.click(screen.getByRole('button', { name: "What's new" }))
  for (let i = 1; i < TOUR_STEPS.length; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText(`${TOUR_STEPS.length} of ${TOUR_STEPS.length}`)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  cleanup()
  page()
  expect(screen.queryByRole('button', { name: "What's new" })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Set up: 4 of 6' }))
  fireEvent.click(screen.getByRole('button', { name: 'Go: First person' }))
  expect(onGo).toHaveBeenCalledWith('people')
  fireEvent.click(screen.getByRole('button', { name: 'Set up: 4 of 6' }))
  fireEvent.click(screen.getByRole('button', { name: 'Hide this' }))
  expect(screen.queryByRole('button', { name: /^Set up/ })).toBeNull()
})

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

test('every accent and background can be read, by day and at night', () => {
  // The surfaces and quiet text of the looks in index.css.
  const day = { surface: ['#ffffff', '#fff7f1'], muted: ['#6b5b4f', '#5b6675'] }
  const night = { surface: ['#241828', '#151b24'], muted: ['#c4b0bf'] }
  for (const [name, t] of Object.entries(TINTS)) {
    for (const [mode, c, s] of [['day', t.day, day], ['night', t.night, night]] as const) {
      const pairs = [['#ffffff', c.fill], [c.on, c.primary], [c.ink, c.soft], ...s.surface.map((x) => [c.primary, x])]
      for (const [a, b] of pairs) expect(contrast(a, b), `${name} ${mode} ${a} on ${b}`).toBeGreaterThanOrEqual(4.5)
      for (const x of s.surface) expect(contrast(c.chart, x), `${name} ${mode} chart`).toBeGreaterThanOrEqual(3)
      for (const b of Object.values(BACK_TINTS)) expect(contrast(c.primary, b[mode]), `${name} ${mode} on ${b[mode]}`).toBeGreaterThanOrEqual(4.5)
    }
  }
  for (const b of Object.values(BACK_TINTS)) {
    for (const m of day.muted) for (const x of [b.day, b.daySoft]) expect(contrast(m, x)).toBeGreaterThanOrEqual(4.5)
    for (const m of night.muted) for (const x of [b.night, b.nightSoft]) expect(contrast(m, x)).toBeGreaterThanOrEqual(4.5)
  }
  expect(Object.values(coloursOver(NO_COLOURS, false)).every((v) => v === null)).toBe(true)
  expect(coloursOver({ accent: 'green', back: 'sky' }, true)).toMatchObject({ '--fill': '#1f6f48', '--bg': '#0b131d' })
  expect([readColours('{"accent":"gold","back":"mint"}'), readColours('x')]).toEqual([{ accent: 'look', back: 'mint' }, NO_COLOURS])
})
