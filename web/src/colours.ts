// An accent colour and a background over any look (owner 2026-12-17, D18). Kept per device.
// The phone has the same values in app/lib/src/ui/theme.dart.

export const ACCENTS = ['look', 'blue', 'green', 'violet', 'rose'] as const
export type Accent = (typeof ACCENTS)[number]
export const ACCENT_LABEL: Record<Accent, string> = { look: 'Default', blue: 'Blue', green: 'Green', violet: 'Violet', rose: 'Rose' }
export const BACKS = ['look', 'plain', 'sky', 'mint', 'sand'] as const
export type Back = (typeof BACKS)[number]
export const BACK_LABEL: Record<Back, string> = { look: 'Default', plain: 'Plain', sky: 'Sky', mint: 'Mint', sand: 'Sand' }
export interface Colours { accent: Accent; back: Back }
export const NO_COLOURS: Colours = { accent: 'look', back: 'look' }

interface Tint { primary: string; fill: string; soft: string; ink: string; chart: string; on: string }
export const TINTS: Record<Exclude<Accent, 'look'>, { day: Tint; night: Tint }> = {
  blue: { day: { primary: '#1f5fd6', fill: '#1f5fd6', soft: '#e6eefc', ink: '#1747a6', chart: '#2f6fb5', on: '#ffffff' }, night: { primary: '#8ab4ff', fill: '#2459c9', soft: '#172640', ink: '#9cc0ff', chart: '#5b9be0', on: '#0b0f14' } },
  green: { day: { primary: '#1f6f48', fill: '#1f6f48', soft: '#dff0e6', ink: '#17573a', chart: '#2f8a5c', on: '#ffffff' }, night: { primary: '#86d6a8', fill: '#1f6f48', soft: '#163324', ink: '#a3e3be', chart: '#4fa879', on: '#08130d' } },
  violet: { day: { primary: '#6a3fb5', fill: '#6a3fb5', soft: '#ece4f9', ink: '#522f8f', chart: '#8560c9', on: '#ffffff' }, night: { primary: '#c3a6ff', fill: '#6a3fb5', soft: '#2b2145', ink: '#d4c0ff', chart: '#9a7be0', on: '#120b1f' } },
  rose: { day: { primary: '#b0305a', fill: '#b0305a', soft: '#fbe2ea', ink: '#8c2447', chart: '#c7527a', on: '#ffffff' }, night: { primary: '#ff9fbc', fill: '#a32d54', soft: '#43202e', ink: '#ffb9ce', chart: '#d9688f', on: '#1f0a12' } },
}
export const BACK_TINTS: Record<Exclude<Back, 'look'>, { day: string; night: string; daySoft: string; nightSoft: string }> = {
  plain: { day: '#f5f5f5', night: '#101010', daySoft: '#fafafa', nightSoft: '#232323' },
  sky: { day: '#eaf1f8', night: '#0b131d', daySoft: '#f5f9fd', nightSoft: '#1a2635' },
  mint: { day: '#ebf4ee', night: '#0b1510', daySoft: '#f5faf7', nightSoft: '#18281f' },
  sand: { day: '#f7f0e3', night: '#17130b', daySoft: '#fcf8f0', nightSoft: '#2a2317' },
}
const NAMES = ['--primary', '--accent', '--fill', '--fill-soft', '--fill-ink', '--on-primary', '--chart', '--bg', '--soft'] as const

/** The custom properties to lay over the look; null gives that one back to the look. */
export function coloursOver(c: Colours, dark: boolean): Record<string, string | null> {
  const out: Record<string, string | null> = Object.fromEntries(NAMES.map((n) => [n, null]))
  if (c.accent !== 'look') {
    const t = TINTS[c.accent][dark ? 'night' : 'day']
    Object.assign(out, { '--primary': t.primary, '--accent': t.ink, '--fill': t.fill, '--fill-soft': t.soft, '--fill-ink': t.ink, '--on-primary': t.on, '--chart': t.chart })
  }
  if (c.back !== 'look') {
    const b = BACK_TINTS[c.back]
    Object.assign(out, dark ? { '--bg': b.night, '--soft': b.nightSoft } : { '--bg': b.day, '--soft': b.daySoft })
  }
  return out
}
export function readColours(text: string | null): Colours {
  try {
    const v = JSON.parse(text ?? 'null') as Partial<Colours> | null
    return { accent: ACCENTS.includes(v?.accent as Accent) ? v!.accent! : 'look', back: BACKS.includes(v?.back as Back) ? v!.back! : 'look' }
  } catch {
    return NO_COLOURS
  }
}
const KEY = 'prfc.colours'
export const keptColours = {
  get: () => readColours(localStorage.getItem(KEY)),
  set: (c: Colours) => localStorage.setItem(KEY, JSON.stringify(c)),
}
