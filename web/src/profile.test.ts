import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { currentProfile, initials, PROFILE_ID, updateProfile } from './profile'

const T = new Date('2026-12-15T07:00:00')
const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))

describe('profile', () => {
  test('defaults before anything is saved', () => {
    expect(currentProfile([])).toEqual({ type: 'profile', id: PROFILE_ID, version: 0, created: '', name: '', theme: 'system', hideNames: true })
  })

  test('each change is a new version; the newest wins', () => {
    const a = updateProfile(currentProfile([]), { name: '  Prashant  ' }, T)
    expect(a).toMatchObject({ version: 1, name: 'Prashant', theme: 'system' })
    const b = updateProfile(a, { theme: 'dark' }, new Date('2026-12-15T08:00:00'))
    expect(b).toMatchObject({ version: 2, name: 'Prashant', theme: 'dark' })
    expect(currentProfile([b, a]).version).toBe(2)
  })

  test('a name is at most 40 characters and a theme is one of three', () => {
    expect(() => updateProfile(currentProfile([]), { name: 'x'.repeat(41) }, T)).toThrow('Keep the name under 40 characters.')
    expect(() => updateProfile(currentProfile([]), { theme: 'blue' as never }, T)).toThrow()
  })

  test('initials for the avatar', () => {
    expect(initials('Prashant K Singh')).toBe('PK')
    expect(initials('  asha ')).toBe('A')
    expect(initials('')).toBe('?')
  })

  test('stored form: round trip, and anything odd is refused', () => {
    const p = updateProfile(currentProfile([]), { name: 'Prashant', theme: 'light', hideNames: false }, T)
    expect(decodeAny(enc(p), PROFILE_ID, 1)).toEqual(p)
    expect(decodeAny(enc({ ...p, theme: 'pink' }), PROFILE_ID, 1)).toBeNull()
    expect(decodeAny(enc({ ...p, name: 7 }), PROFILE_ID, 1)).toBeNull()
    expect(decodeAny(enc({ ...p, hideNames: 'yes' }), PROFILE_ID, 1)).toBeNull()
    expect(decodeAny(enc({ ...p, id: 'other' }), 'other', 1)).toBeNull()
  })
})
