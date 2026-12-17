// Habits, food, groceries and the owner's own portions (owner, 2026-12-17: generic first, customise
// later). Pure functions; the phone has the same in app/lib/src/life.dart. Amounts are always kept
// on the entry itself, so changing a portion later never changes what was eaten or drunk.

import { latest } from './decisions'
import foods from './foods.json'
import { currentLogs, currentTargets, type HealthLog, type HealthTarget } from './health'
import { AREAS, type Area } from './records'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v)
const isStr = (v: unknown, max: number, min = 0): v is string => typeof v === 'string' && v.length <= max && v.trim().length >= min
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const opt = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v)
const dayNumber = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd) / 86_400_000 }
const round1 = (x: number) => Math.round(x * 10) / 10

function text(v: string, what: string, max: number): string {
  const t = v.trim()
  if (!t) throw new Error(what)
  if (t.length > max) throw new Error(`That is too long (${max} letters at most).`)
  return t
}
function day(v: string): string {
  if (!isDay(v)) throw new Error('Pick the day.')
  return v
}
/** Drops what is not set, so a record never carries empty fields. */
const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

// ------------------------------------------------------------------ habits

export const HABIT_MODES = ['daily', 'challenge', 'without'] as const
export type HabitMode = (typeof HABIT_MODES)[number]
export const HABIT_MODE_LABEL: Record<HabitMode, string> = { daily: 'Every day', challenge: 'Challenge', without: 'Days without' }
/** Each length is a level: 7 days is level 1, 30 days is level 4. */
export const CHALLENGES = [7, 14, 21, 30] as const
export type ChallengeDays = (typeof CHALLENGES)[number]
export const HABIT_WHENS = ['morning', 'any', 'night'] as const
export type HabitWhen = (typeof HABIT_WHENS)[number]
export const HABIT_WHEN_LABEL: Record<HabitWhen, string> = { morning: 'Morning routine', any: 'Any time', night: 'Night routine' }
/** Offered at first; any other name is allowed. */
export const HABIT_IDEAS: { name: string; mode: HabitMode; when?: HabitWhen; days?: ChallengeDays }[] = [
  { name: 'Walk 30 minutes', mode: 'daily' },
  { name: 'Read 10 pages', mode: 'daily', when: 'night' },
  { name: 'Make the bed', mode: 'daily', when: 'morning' },
  { name: 'Early to bed', mode: 'challenge', days: 7 },
  { name: 'No sugar', mode: 'without' },
  { name: 'No smoking', mode: 'without' },
]
const MILESTONES = [1, 3, 7, 14, 21, 30, 60, 90, 180, 365]

export interface Habit {
  type: 'habit'
  id: string
  version: number
  created: string
  name: string
  mode: HabitMode
  when: HabitWhen
  start: string
  /** Challenges only. */
  days?: ChallengeDays
  area: Area
  status: 'active' | 'archived'
  /** A group from the planner: "Study and reading" or one of the owner's own. */
  part?: string
}
/** One day's answer. The last one written for a day counts, so a tick can be taken back. */
export interface HabitTick {
  type: 'habitTick'
  id: string
  version: 1
  created: string
  habitId: string
  day: string
  /** For "days without", false is a slip. */
  done: boolean
}

export function newHabit(f: { name: string; mode: HabitMode; when?: HabitWhen; start: string; days?: ChallengeDays; area: Area; part?: string }, now: Date, id: string): Habit {
  if (f.mode === 'challenge' && !CHALLENGES.includes(f.days as ChallengeDays)) throw new Error('Pick 7, 14, 21 or 30 days.')
  return tidy({ type: 'habit' as const, id, version: 1, created: now.toISOString(), name: text(f.name, 'Name it first.', 80), mode: f.mode, when: f.when ?? 'any', start: day(f.start), days: f.mode === 'challenge' ? f.days : undefined, area: f.area, status: 'active' as const, part: f.part || undefined })
}
export function changeHabit(h: Habit, patch: Partial<Pick<Habit, 'name' | 'when' | 'area' | 'status' | 'part'>>, now: Date): Habit {
  return tidy({ ...h, ...patch, name: text(patch.name ?? h.name, 'Name it first.', 80), version: h.version + 1, created: now.toISOString() })
}
export const newTick = (habitId: string, d: string, done: boolean, now: Date, id: string): HabitTick => ({ type: 'habitTick', id, version: 1, created: now.toISOString(), habitId, day: day(d), done })

export interface HabitState {
  doneToday: boolean
  /** Days in a row (or days without), now and the longest ever. */
  run: number
  best: number
  /** Challenges. */
  level?: number
  day?: number
  count?: number
  state?: 'running' | 'won' | 'over'
  /** Days without: the next milestone. */
  next?: number
}

export function habitState(h: Habit, ticks: HabitTick[], today: string): HabitState {
  const last = new Map<string, HabitTick>()
  for (const t of ticks) if (t.habitId === h.id && (last.get(t.day)?.created ?? '') <= t.created) last.set(t.day, t)
  const now = dayNumber(today)
  if (h.mode === 'without') {
    const slips = [...last.values()].filter((t) => !t.done && t.day >= h.start && t.day <= today).map((t) => dayNumber(t.day)).sort((a, b) => a - b)
    const from = [dayNumber(h.start), ...slips]
    const runs = from.map((d, i) => (from[i + 1] ?? now) - d)
    const run = Math.max(0, runs.at(-1)!)
    return { doneToday: false, run, best: Math.max(0, ...runs), next: MILESTONES.find((m) => m > run) ?? (Math.floor(run / 365) + 1) * 365 }
  }
  const done = new Set([...last.values()].filter((t) => t.done && t.day <= today).map((t) => dayNumber(t.day)))
  const doneToday = done.has(now)
  let run = 0
  for (let d = doneToday ? now : now - 1; done.has(d); d--) run++
  let best = 0
  for (const d of done) {
    if (done.has(d - 1)) continue
    let k = 1
    while (done.has(d + k)) k++
    best = Math.max(best, k)
  }
  if (h.mode === 'daily') return { doneToday, run, best }
  const days = h.days!
  const start = dayNumber(h.start)
  const count = [...done].filter((d) => d >= start && d < start + days).length
  const state = count === days ? 'won' : now >= start + days ? 'over' : 'running'
  return { doneToday, run, best, level: CHALLENGES.indexOf(days) + 1, day: Math.min(days, Math.max(1, now - start + 1)), count, state }
}

// ------------------------------------------------------------------ portions and water

export const UNITS = ['g', 'ml', 'pieces'] as const
export type Unit = (typeof UNITS)[number]
/** "1 piece", "2 pieces", "150 g". */
export const measure = (amount: number, unit?: Unit) => `${amount.toLocaleString('en-IN')} ${amount === 1 && unit === 'pieces' ? 'piece' : (unit ?? '')}`.trim()
export const WATER_STEPS = [250, 500]
export const WATER_GOAL_ML = 2000
export const PROTEIN_GOAL_G = 60

/** The owner's own container or serving: "Green tin bottle, 750 ml". */
export interface Portion {
  type: 'portion'
  id: string
  version: number
  created: string
  use: 'water' | 'food'
  name: string
  amount: number
  unit: Unit
  protein?: number
  kcal?: number
  icon?: string
  /** Lower comes first; new ones go to the end. */
  order: number
  hidden?: boolean
}
type PortionFields = Pick<Portion, 'use' | 'name' | 'amount' | 'unit' | 'protein' | 'kcal' | 'icon'>

function portionOk(p: Portion): Portion {
  text(p.name, 'Name it first.', 60)
  if (!isNum(p.amount, 0.1, 10_000)) throw new Error('How much is it? Enter a number.')
  if (p.use === 'water' && p.unit !== 'ml') throw new Error('Water is measured in ml.')
  if (!opt(p.protein, (v) => isNum(v, 0, 500)) || !opt(p.kcal, (v) => isNum(v, 0, 10_000))) throw new Error('Protein and kcal are numbers.')
  return tidy({ ...p, name: p.name.trim() })
}
export const newPortion = (f: PortionFields, now: Date, id: string): Portion => portionOk({ type: 'portion', id, version: 1, created: now.toISOString(), ...f, order: now.getTime() })
export const changePortion = (p: Portion, patch: Partial<Omit<PortionFields, 'use'> & Pick<Portion, 'order' | 'hidden'>>, now: Date): Portion =>
  portionOk({ ...p, ...patch, version: p.version + 1, created: now.toISOString() })
export const allPortions = (all: Portion[], use: Portion['use']): Portion[] => latest(all).filter((p) => p.use === use).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
export const portionsFor = (all: Portion[], use: Portion['use']): Portion[] => allPortions(all, use).filter((p) => !p.hidden)

export function waterToday(logs: HealthLog[], targets: HealthTarget[], today: string): { ml: number; goal: number } {
  const ml = currentLogs(logs).filter((l) => l.kind === 'water' && l.day === today).reduce((s, l) => s + l.value, 0)
  return { ml, goal: currentTargets(targets).waterMl ?? WATER_GOAL_ML }
}

// ------------------------------------------------------------------ food

export interface Food {
  name: string
  amount: number
  unit: Unit
  protein: number
  kcal: number
}
/** Rough guides, not exact figures. */
export const FOODS = foods as Food[]

/** The same food in another amount. */
export function scaled(f: Pick<Portion, 'amount' | 'unit' | 'protein' | 'kcal'>, amount: number): { amount: number; unit: Unit; protein?: number; kcal?: number } {
  const x = amount / f.amount
  return tidy({ amount, unit: f.unit, protein: f.protein === undefined ? undefined : round1(f.protein * x), kcal: f.kcal === undefined ? undefined : Math.round(f.kcal * x) })
}

export const MEALS = ['breakfast', 'lunch', 'snack', 'dinner'] as const
export type MealKind = (typeof MEALS)[number]
export const MEAL_LABEL: Record<MealKind, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' }
export const mealNow = (now: Date): MealKind => { const h = now.getHours(); return h >= 4 && h < 11 ? 'breakfast' : h >= 11 && h < 16 ? 'lunch' : h >= 16 && h < 19 ? 'snack' : 'dinner' }

export interface Meal {
  type: 'meal'
  id: string
  version: number
  created: string
  day: string
  meal: MealKind
  text: string
  place: 'home' | 'outside'
  area: Area
  amount?: number
  unit?: Unit
  protein?: number
  kcal?: number
  /** The spend it cost (one entry, shown in Money too). */
  spendId?: string
  /** A sealed picture. */
  photoId?: string
  note?: string
  removed?: boolean
}
export function newMeal(f: Omit<Meal, 'type' | 'id' | 'version' | 'created' | 'removed'>, now: Date, id: string): Meal {
  const m: Meal = tidy({ type: 'meal' as const, id, version: 1, created: now.toISOString(), ...f, day: day(f.day), text: text(f.text, 'Write what you ate.', 200), note: f.note?.trim() || undefined })
  if (!decodeMeal(m as unknown as Record<string, unknown>)) throw new Error('Check the amounts: they are numbers, zero or more.')
  return m
}
export const changeMeal = (m: Meal, patch: Partial<Omit<Meal, 'type' | 'id' | 'version' | 'created'>>, now: Date): Meal => tidy({ ...m, ...patch, version: m.version + 1, created: now.toISOString() })

export function foodToday(all: Meal[], targets: HealthTarget[], today: string): { meals: Meal[]; protein: number; kcal: number; goal: number } {
  const meals = latest(all).filter((m) => !m.removed && m.day === today).sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal))
  const sum = (k: 'protein' | 'kcal') => round1(meals.reduce((s, m) => s + (m[k] ?? 0), 0))
  return { meals, protein: sum('protein'), kcal: sum('kcal'), goal: currentTargets(targets).proteinG ?? PROTEIN_GOAL_G }
}

// ------------------------------------------------------------------ groceries and the week's meals

export interface Grocery {
  type: 'grocery'
  id: string
  version: number
  created: string
  text: string
  /** "2 L", "1 kg": as the owner writes it. */
  qty: string
  got: boolean
  removed?: boolean
}
export const newGrocery = (t: string, qty: string, now: Date, id: string): Grocery => ({ type: 'grocery', id, version: 1, created: now.toISOString(), text: text(t, 'Write what to buy.', 120), qty: qty.trim().slice(0, 40), got: false })
export const changeGrocery = (g: Grocery, patch: Partial<Pick<Grocery, 'got' | 'removed'>>, now: Date): Grocery => ({ ...g, ...patch, version: g.version + 1, created: now.toISOString() })
/** To buy first, then what is already got; in the order written. */
export const groceryList = (all: Grocery[]): Grocery[] => latest(all).filter((g) => !g.removed).sort((a, b) => Number(a.got) - Number(b.got))

export interface MealPlan {
  type: 'mealPlan'
  id: string
  version: 1
  created: string
  day: string
  meal: MealKind
  /** Empty clears it. */
  text: string
}
export const newPlan = (d: string, meal: MealKind, t: string, now: Date, id: string): MealPlan => ({ type: 'mealPlan', id, version: 1, created: now.toISOString(), day: day(d), meal, text: t.trim().slice(0, 120) })
export function planFor(all: MealPlan[], d: string, meal: MealKind): string {
  let best: MealPlan | null = null
  for (const p of all) if (p.day === d && p.meal === meal && (!best || p.created >= best.created)) best = p
  return best?.text ?? ''
}

// ------------------------------------------------------------------ the planner: which parts show

export const PLANNER_PARTS = ['water', 'mood', 'routines', 'study', 'food', 'groceries', 'mealPlan'] as const
export type PlannerPart = (typeof PLANNER_PARTS)[number]
export const PLANNER_LABEL: Record<PlannerPart, string> = { water: 'Water', mood: 'Mood', routines: 'Morning and night routines', study: 'Study and reading', food: 'Meals and protein', groceries: 'Groceries', mealPlan: 'Meals for the week' }
/** One record, like the profile: the same fixed UUID on every device. */
export const PLANNER_ID = '70f11e00-0000-4000-8000-000000000002'
export const MAX_OWN_PARTS = 10

export interface Planner {
  type: 'planner'
  id: typeof PLANNER_ID
  version: number
  created: string
  /** Switched off: not shown, nothing is lost. */
  off: PlannerPart[]
  /** The owner's own groups of habits: "Gym log". */
  own: string[]
}
export const BASIC_PLANNER: Planner = { type: 'planner', id: PLANNER_ID, version: 0, created: '', off: ['study'], own: [] }
export const currentPlanner = (all: Planner[]): Planner => all.reduce((best, p) => (p.version > best.version ? p : best), BASIC_PLANNER)
export function changePlanner(p: Planner, patch: Pick<Planner, 'off' | 'own'>, now: Date): Planner {
  const own = patch.own.map((x) => text(x, 'Name it first.', 40))
  if (new Set([...own, PLANNER_LABEL.study].map((x) => x.toLowerCase())).size <= own.length) throw new Error('That name is there already.')
  if (own.length > MAX_OWN_PARTS) throw new Error(`Up to ${MAX_OWN_PARTS} parts of your own.`)
  return { ...p, off: PLANNER_PARTS.filter((x) => patch.off.includes(x)), own, version: p.version + 1, created: now.toISOString() }
}

export interface HabitGroup {
  title: string
  habits: Habit[]
}
/** The active habits under their headings. One whose group is gone or switched off shows under "Any time". */
export function habitGroups(all: Habit[], planner: Planner): HabitGroup[] {
  const on = (p: PlannerPart) => !planner.off.includes(p)
  const named = [...(on('study') ? [PLANNER_LABEL.study] : []), ...planner.own]
  const whens = on('routines') ? HABIT_WHENS : (['any'] as const)
  const groups = new Map<string, Habit[]>([...whens.map((w) => HABIT_WHEN_LABEL[w]), ...named].map((t) => [t, []]))
  for (const h of latest(all)) {
    if (h.status !== 'active') continue
    const key = h.part && named.includes(h.part) ? h.part : HABIT_WHEN_LABEL[h.when]
    ;(groups.get(key) ?? groups.get(HABIT_WHEN_LABEL.any)!).push(h)
  }
  return [...groups].map(([title, habits]) => ({ title, habits }))
}

// ------------------------------------------------------------------ stored form

type Raw = Record<string, unknown>
const isFlag = (v: unknown) => typeof v === 'boolean'
export type LifeRecord = Habit | HabitTick | Portion | Meal | Grocery | MealPlan | Planner

export function decodeMeal(v: Raw): Meal | null {
  const ok =
    isDay(v.day) && MEALS.includes(v.meal as MealKind) && isStr(v.text, 200, 1) && (v.place === 'home' || v.place === 'outside') && AREAS.includes(v.area as Area) &&
    opt(v.amount, (x) => isNum(x, 0, 10_000)) && opt(v.unit, (x) => UNITS.includes(x as Unit)) && opt(v.protein, (x) => isNum(x, 0, 500)) && opt(v.kcal, (x) => isNum(x, 0, 10_000)) &&
    opt(v.spendId, (x) => isStr(x, 100, 1)) && opt(v.photoId, (x) => isStr(x, 100, 1)) && opt(v.note, (x) => isStr(x, 2000)) && opt(v.removed, isFlag)
  return ok ? (v as unknown as Meal) : null
}

/** null for a kind that is not here, or for anything unexpected. */
export function decodeLife(v: Raw, version: number): LifeRecord | null {
  const ok = (() => {
    switch (v.type) {
      case 'habit':
        return isStr(v.name, 80, 1) && HABIT_MODES.includes(v.mode as HabitMode) && HABIT_WHENS.includes(v.when as HabitWhen) && isDay(v.start) && AREAS.includes(v.area as Area) &&
          (v.mode === 'challenge' ? CHALLENGES.includes(v.days as ChallengeDays) : v.days === undefined) && (v.status === 'active' || v.status === 'archived') && opt(v.part, (x) => isStr(x, 40, 1))
      case 'habitTick':
        return version === 1 && isStr(v.habitId, 100, 1) && isDay(v.day) && isFlag(v.done)
      case 'portion':
        return (v.use === 'food' || (v.use === 'water' && v.unit === 'ml')) && isStr(v.name, 60, 1) && isNum(v.amount, 0.1, 10_000) && UNITS.includes(v.unit as Unit) &&
          opt(v.protein, (x) => isNum(x, 0, 500)) && opt(v.kcal, (x) => isNum(x, 0, 10_000)) && opt(v.icon, (x) => isStr(x, 16)) && isNum(v.order, -1e15, 1e15) && opt(v.hidden, isFlag)
      case 'meal':
        return decodeMeal(v) !== null
      case 'grocery':
        return isStr(v.text, 120, 1) && isStr(v.qty, 40) && isFlag(v.got) && opt(v.removed, isFlag)
      case 'mealPlan':
        return version === 1 && isDay(v.day) && MEALS.includes(v.meal as MealKind) && isStr(v.text, 120)
      case 'planner':
        return v.id === PLANNER_ID && Array.isArray(v.off) && v.off.every((x) => PLANNER_PARTS.includes(x as PlannerPart)) && Array.isArray(v.own) && v.own.length <= MAX_OWN_PARTS && v.own.every((x) => isStr(x, 40, 1))
      default:
        return false
    }
  })()
  return ok ? (v as unknown as LifeRecord) : null
}
