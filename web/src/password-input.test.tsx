// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { ConnectDialog } from './screens/Connect'
import { NewPassword } from './screens/NewPassword'
import { PasswordInput } from './screens/PasswordInput'
import { Reports } from './screens/Reports'
import { SecurityCard } from './screens/Security'
import { Setup } from './screens/Setup'
import { Unlock } from './screens/Unlock'

// The Connect dialog shows its box only in a build that has a server address.
vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), SERVER: 'http://127.0.0.1:1' }))

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(cleanup)

const eye = () => screen.getByRole('button', { name: /^(Show|Hide) password$/ })

function box(extra: { onSubmit?: () => void } = {}) {
  render(
    <form onSubmit={(e) => { e.preventDefault(); extra.onSubmit?.() }}>
      <PasswordInput label="Password" autoComplete="current-password" defaultValue="evening review" />
      <button>Open</button>
    </form>,
  )
  return screen.getByLabelText<HTMLInputElement>('Password')
}

describe('the show password button', () => {
  test('starts hidden; a click shows; another click hides; the name and state follow', () => {
    const input = box()
    expect([input.type, eye().getAttribute('aria-label'), eye().getAttribute('aria-pressed')]).toEqual(['password', 'Show password', 'false'])
    fireEvent.click(eye())
    expect([input.type, eye().getAttribute('aria-label'), eye().getAttribute('aria-pressed')]).toEqual(['text', 'Hide password', 'true'])
    fireEvent.click(eye())
    expect([input.type, eye().getAttribute('aria-label')]).toEqual(['password', 'Show password'])
  })
  test('does not submit the form, and is reachable with the keyboard', () => {
    const onSubmit = vi.fn()
    box({ onSubmit })
    fireEvent.click(eye())
    expect(onSubmit).not.toHaveBeenCalled()
    expect(eye().getAttribute('type')).toBe('button')
    expect(eye().tabIndex).toBe(0)
  })
  test('keeps the text, the cursor and the focus', () => {
    const input = box()
    input.focus()
    input.setSelectionRange(3, 5)
    // A press that is not prevented would move the focus to the button.
    expect(fireEvent.mouseDown(eye())).toBe(false)
    fireEvent.click(eye())
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['evening review', 3, 5])
    expect(document.activeElement).toBe(input)
  })
  test('showing turns on no spelling help and keeps autocomplete as it was', () => {
    const input = box()
    for (let i = 0; i < 2; i++) {
      expect(input.getAttribute('autocomplete')).toBe('current-password')
      expect(input.getAttribute('spellcheck')).toBe('false')
      expect(input.getAttribute('autocorrect')).toBe('off')
      expect(input.getAttribute('autocapitalize')).toBe('none')
      fireEvent.click(eye())
    }
  })
  test('hides again when the form is sent', () => {
    const input = box()
    fireEvent.click(eye())
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(input.type).toBe('password')
  })
  test('hides again when its dialog closes, so it opens hidden next time', () => {
    const { container } = render(<dialog open><PasswordInput label="Setup token" /></dialog>)
    const input = screen.getByLabelText<HTMLInputElement>('Setup token')
    fireEvent.click(eye())
    expect(input.type).toBe('text')
    fireEvent(container.querySelector('dialog')!, new Event('close'))
    expect(input.type).toBe('password')
  })
})

describe('every box for a password has it', () => {
  const nothing = async () => {}
  const screens: [string, React.ReactElement, number][] = [
    ['Setup', <Setup onCreate={nothing} />, 2],
    ['Unlock', <Unlock onUnlock={nothing} onRecover={nothing} />, 1],
    ['NewPassword', <NewPassword onSave={nothing} />, 2],
    ['Security', <SecurityCard onChange={nothing} />, 3],
    ['Connect', <ConnectDialog open onClose={() => {}} onConnect={nothing} />, 1],
    ['Reports', <Reports records={[]} now={new Date('2026-12-17T10:00:00')} hideNamesDefault={false} />, 2],
  ]
  test.each(screens)('%s', (_, ui, boxes) => {
    const { container } = render(ui)
    expect(container.querySelectorAll('input[type=password]')).toHaveLength(boxes)
    expect(container.querySelectorAll('button[aria-label="Show password"]')).toHaveLength(boxes)
  })
  test('no screen has a password box of its own making', () => {
    const own = readdirSync('src/screens').filter((f) => /type=["{]['"]?password/.test(readFileSync(`src/screens/${f}`, 'utf8')))
    expect(own).toEqual([])
  })
})
