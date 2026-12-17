import { expect, test } from 'vitest'
import { serverAt } from './api'

test('the server this page talks to: a fixed address, its own address, or none', () => {
  const here = 'https://prfc.example'
  expect(serverAt('https://api.example', false, here)).toBe('https://api.example')
  expect(serverAt('self', false, here)).toBe(here)
  expect(serverAt('', true, here)).toBe(here)
  expect(serverAt('', false, here)).toBe('')
})
