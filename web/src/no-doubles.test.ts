// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { noDoubles } from './no-doubles'

let off = () => {}
const sent = vi.fn((e: Event) => e.preventDefault()), tapped = vi.fn()
beforeEach(() => {
  document.body.innerHTML = '<form><input><button id="add"><b>Add</b></button><button id="more" type="button">+</button></form>'
  document.querySelector('form')!.addEventListener('submit', sent)
  document.querySelector('#more')!.addEventListener('click', tapped)
  off = noDoubles(document)
})
afterEach(() => { off(); vi.clearAllMocks() })
const click = (at: string, detail: number) => document.querySelector(at)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))

test('a double click on a form button sends the form once', () => {
  click('#add b', 1)
  click('#add b', 2)
  expect(sent).toHaveBeenCalledTimes(1)
})
test('two separate clicks, and a click from the keyboard, still count', () => {
  click('#add', 1)
  click('#add', 1)
  click('#add', 0)
  expect(sent).toHaveBeenCalledTimes(3)
})
test('other buttons may be pressed quickly, like a plus', () => {
  click('#more', 1)
  click('#more', 2)
  expect(tapped).toHaveBeenCalledTimes(2)
})
test('a held Enter is stopped, the first one is not', () => {
  const press = (repeat: boolean) => document.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }))
  expect([press(false), press(true)]).toEqual([true, false])
})
