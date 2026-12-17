// How big the board is drawn (owner 2026-12-17, D30): from the window, or as the owner picks.
// Kept on this device only: a laptop and a tablet each have their own.

export const SCREENS = ['auto', '13', '14', '16', 'tablet'] as const
export type Screen = (typeof SCREENS)[number]
export const SCREEN_LABEL: Record<Screen, { name: string; sub: string }> = {
  auto: { name: 'Automatic', sub: 'From the size of the window' },
  '13': { name: '13 inch', sub: 'Smaller text, tighter cards, a narrower menu' },
  '14': { name: '14 inch', sub: 'A little tighter' },
  '16': { name: '16 inch', sub: 'Full size' },
  tablet: { name: 'Tablet', sub: 'Two columns and bigger buttons' },
}

export type Drawn = Exclude<Screen, 'auto'> | 'phone'
/** What is drawn. A phone-sized window is always drawn for a phone. */
export function drawnFor(choice: Screen, width: number): Drawn {
  if (width <= 600) return 'phone'
  if (choice !== 'auto') return choice
  return width <= 900 ? 'tablet' : width < 1400 ? '13' : width < 1640 ? '14' : '16'
}

const KEY = 'prfc.screen'
type Kept = Pick<Storage, 'getItem' | 'setItem'>
export const screenSize = {
  get(store: Kept = localStorage): Screen {
    const v = store.getItem(KEY) as Screen
    return SCREENS.includes(v) ? v : 'auto'
  },
  set(s: Screen, store: Kept = localStorage) {
    store.setItem(KEY, s)
  },
}
