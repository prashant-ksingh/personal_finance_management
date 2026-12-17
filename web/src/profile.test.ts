import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { currentProfile, initials, LEGACY_PROFILE_ID, lookOf, PROFILE_ID, THEMES, updateProfile, type Profile } from './profile'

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

  test('a name is at most 40 characters and a theme is one of the five looks', () => {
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

  test('the profile id is a UUID the server accepts (2026-12-17: "profile" was refused with 422 and stopped all sync)', () => {
    expect(PROFILE_ID).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(updateProfile(currentProfile([]), { name: 'A' }, T).id).toBe(PROFILE_ID)
  })

  test('an old profile saved as "profile" still reads, and the next change moves it to the new id', () => {
    const old = { type: 'profile', id: LEGACY_PROFILE_ID, version: 3, created: T.toISOString(), name: 'Prashant', theme: 'dark', hideNames: true }
    const read = decodeAny(enc(old), LEGACY_PROFILE_ID, 3) as Profile
    expect(read).toEqual(old)
    expect(currentProfile([read])).toMatchObject({ name: 'Prashant', theme: 'dark', version: 3 })
    const next = updateProfile(currentProfile([read]), { theme: 'light' }, T)
    expect(next).toMatchObject({ id: PROFILE_ID, version: 4, name: 'Prashant', theme: 'light' })
    expect(currentProfile([read, next])).toBe(next)
  })

  test('five looks; the device setting stays the default (owner 2026-12-17)', () => {
    expect(THEMES).toEqual(['system', 'peach', 'light', 'plum', 'dark', 'device'])
    expect(currentProfile([]).theme).toBe('system')
    for (const t of THEMES) expect(updateProfile(currentProfile([]), { theme: t }, T).theme).toBe(t)
    const plum = updateProfile(currentProfile([]), { theme: 'plum' }, T)
    expect(decodeAny(enc(plum), PROFILE_ID, 1)).toMatchObject({ theme: 'plum' })
  })

  test('Black where none was picked; the device setting means Peach by day and Plum at night; a chosen look ignores the device', () => {
    expect(lookOf('system', false)).toEqual({ palette: 'dark', dark: true })
    expect(lookOf('system', true)).toEqual({ palette: 'dark', dark: true })
    expect(lookOf('device', false)).toEqual({ palette: 'peach', dark: false })
    expect(lookOf('device', true)).toEqual({ palette: 'plum', dark: true })
    expect(lookOf('peach', true)).toEqual({ palette: 'peach', dark: false })
    expect(lookOf('light', true)).toEqual({ palette: 'light', dark: false })
    expect(lookOf('plum', false)).toEqual({ palette: 'plum', dark: true })
    expect(lookOf('dark', false)).toEqual({ palette: 'dark', dark: true })
  })
})
