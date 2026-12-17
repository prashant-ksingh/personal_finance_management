// The owner's profile: name on the board and display choices. One record, versioned like every other.

/** A fixed UUID: the server stores only UUID ids (2026-12-17). The same on every device. */
export const PROFILE_ID = '70f11e00-0000-4000-8000-000000000001'
/** Before 2026-12-17 the profile was saved as "profile": still read, never sent (the server refuses it). */
export const LEGACY_PROFILE_ID = 'profile'
/**
 * The looks. Black ('dark') is the default (owner 2026-12-17, D37). 'system' is what a board holds where no look was
 * ever picked, so it shows the default; 'device' follows the device: Peach by day, Plum at night.
 */
export const THEMES = ['system', 'peach', 'light', 'plum', 'dark', 'device'] as const
export type Theme = (typeof THEMES)[number]
/** What the Look dialog offers, the default first. */
export const PICKS: readonly Theme[] = ['dark', 'peach', 'light', 'plum', 'device']
export const pickOf = (t: Theme): Exclude<Theme, 'system'> => (t === 'system' ? 'dark' : t)
const MAX_NAME = 40

export interface Profile {
  type: 'profile'
  id: typeof PROFILE_ID | typeof LEGACY_PROFILE_ID
  version: number
  created: string
  name: string
  theme: Theme
  /** Default for exports: people become Person A, Person B… */
  hideNames: boolean
}

const DEFAULT: Profile = { type: 'profile', id: PROFILE_ID, version: 0, created: '', name: '', theme: 'system', hideNames: true }

/** The newest saved version, or the defaults. */
export function currentProfile(all: Profile[]): Profile {
  return all.reduce<Profile>((best, p) => (p.version > best.version ? p : best), DEFAULT)
}

export function updateProfile(p: Profile, patch: Partial<Pick<Profile, 'name' | 'theme' | 'hideNames'>>, now: Date): Profile {
  const next: Profile = { ...p, ...patch, id: PROFILE_ID, version: p.version + 1, created: now.toISOString() }
  next.name = next.name.trim()
  if (next.name.length > MAX_NAME) throw new Error(`Keep the name under ${MAX_NAME} characters.`)
  if (!THEMES.includes(next.theme)) throw new Error('Choose a look: Black, Peach, Light, Plum or the device setting.')
  return next
}

/** The palette a look shows, and whether it is a dark one. 'device' follows light or dark on the device. */
export function lookOf(picked: Theme, deviceDark: boolean): { palette: Exclude<Theme, 'system' | 'device'>; dark: boolean } {
  const theme = pickOf(picked)
  if (theme === 'device') return deviceDark ? { palette: 'plum', dark: true } : { palette: 'peach', dark: false }
  return { palette: theme, dark: theme === 'plum' || theme === 'dark' }
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.length ? parts.slice(0, 2).map((w) => w[0].toUpperCase()).join('') : '?'
}

export function decodeProfile(v: Record<string, unknown>): Profile | null {
  const ok =
    (v.id === PROFILE_ID || v.id === LEGACY_PROFILE_ID) &&
    typeof v.name === 'string' && v.name.length <= MAX_NAME &&
    THEMES.includes(v.theme as Theme) &&
    typeof v.hideNames === 'boolean'
  return ok ? (v as unknown as Profile) : null
}
