import { describe, expect, test } from 'vitest'
import { boardUrl, inviteUrl, placeOf, startCodeIn } from './place'

const at = (url: string) => new URL(url)

describe('which board an address is for', () => {
  test('without a root domain in the build there is one board, as before', () => {
    expect(placeOf('prashant.prfc.in', '')).toEqual({ kind: 'single' })
  })
  test('the root and www are for signing up; one label in front is a board', () => {
    expect(placeOf('prfc.in', 'prfc.in')).toEqual({ kind: 'root' })
    expect(placeOf('www.prfc.in', 'prfc.in')).toEqual({ kind: 'root' })
    expect(placeOf('prashant-k.prfc.in', 'prfc.in')).toEqual({ kind: 'board', name: 'prashant-k' })
    expect(placeOf('Prashant.PRFC.in', 'prfc.in')).toEqual({ kind: 'board', name: 'prashant' })
    expect(placeOf('prashant.localhost', 'localhost')).toEqual({ kind: 'board', name: 'prashant' })
  })
  test('any other address is not taken for a board', () => {
    for (const h of ['evilprfc.in', 'a.b.prfc.in', 'prfc.in.evil.com', '127.0.0.1', '.prfc.in']) {
      expect(placeOf(h, 'prfc.in'), h).toEqual({ kind: 'root' })
    }
  })
})

describe('links between the root and the boards', () => {
  test('a new board opens at its own address, with the start code where no server sees it', () => {
    const u = new URL(boardUrl(at('https://www.prfc.in/join#x'), 'prfc.in', 'prashant', 'abc_-1'))
    expect([u.origin, u.pathname, u.search, u.hash]).toEqual(['https://prashant.prfc.in', '/', '', '#start=abc_-1'])
  })
  test('the port is kept on a local server', () => {
    expect(boardUrl(at('http://localhost:8199/'), 'localhost', 'anna')).toBe('http://anna.localhost:8199/')
    expect(inviteUrl(at('http://anna.localhost:8199/'), 'localhost', 'c0de')).toBe('http://localhost:8199/join#c0de')
  })
  test('an invite link goes to the root address', () => {
    expect(inviteUrl(at('https://prashant.prfc.in/'), 'prfc.in', 'c0de')).toBe('https://prfc.in/join#c0de')
  })
  test('the start code is read from the address, and nothing else is taken for one', () => {
    expect(startCodeIn('#start=abc_-1')).toBe('abc_-1')
    for (const h of ['', '#', '#start=', '#other=abc', '#start=<b>', '#xstart=abc']) expect(startCodeIn(h), h).toBeNull()
  })
})
