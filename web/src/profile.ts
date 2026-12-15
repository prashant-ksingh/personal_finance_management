// The owner's profile: name on the board and display choices. One record, versioned like every other.

export const PROFILE_ID = 'profile'
export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]
const MAX_NAME = 40

export interface Profile {
  type: 'profile'
  id: typeof PROFILE_ID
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
  const next: Profile = { ...p, ...patch, version: p.version + 1, created: now.toISOString() }
  next.name = next.name.trim()
  if (next.name.length > MAX_NAME) throw new Error(`Keep the name under ${MAX_NAME} characters.`)
  if (!THEMES.includes(next.theme)) throw new Error('Choose light, dark or the device setting.')
  return next
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.length ? parts.slice(0, 2).map((w) => w[0].toUpperCase()).join('') : '?'
}

export function decodeProfile(v: Record<string, unknown>): Profile | null {
  const ok =
    v.id === PROFILE_ID &&
    typeof v.name === 'string' && v.name.length <= MAX_NAME &&
    THEMES.includes(v.theme as Theme) &&
    typeof v.hideNames === 'boolean'
  return ok ? (v as unknown as Profile) : null
}
