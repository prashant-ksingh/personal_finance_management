// The switch on Today (owner 2026-12-17): Personal, Both or Work. Both shows everything; the other
// two show their own records and those marked "both". It reads the area every record already has.
import type { Area } from './records'

/** In the order of the switch. */
export const AREA_VIEWS: readonly Area[] = ['personal', 'both', 'professional']
export const AREA_SHORT: Record<Area, string> = { professional: 'Work', personal: 'Personal', both: 'Both' }

/** A record without an area (a person, a review) always shows. */
export const inView = (view: Area, area: Area | undefined): boolean => view === 'both' || area === undefined || area === 'both' || area === view

/** Kept on this device only (a setting of the browser, not a record of the board). */
type Kept = Pick<Storage, 'getItem' | 'setItem'>
const KEY = 'prfc.todayArea'
export const todayArea = {
  get(store: Kept = localStorage): Area {
    const v = store.getItem(KEY) as Area
    return AREA_VIEWS.includes(v) ? v : 'both'
  },
  set(a: Area, store: Kept = localStorage) {
    store.setItem(KEY, a)
  },
}
