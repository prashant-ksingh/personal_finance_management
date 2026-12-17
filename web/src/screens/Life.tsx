// The Health tab's other parts: water, mood, habits, food, groceries and the week's meals.
// Everything works with no setup; "Customise" is where it is used, never a first step.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { latest, type BoardRecord } from '../decisions'
import { overLimits, type Limit } from '../finance'
import type { FileChunk, FileMeta } from '../files'
import { newFile } from '../files'
import { currentLogs, newHealthLog, removeLog, type HealthLog, type HealthTarget } from '../health'
import { mealPhoto } from '../images'
import {
  allPortions, BASIC_PLANNER, changeGrocery, changeHabit, changeMeal, changePlanner, changePortion, CHALLENGES, foodToday, FOODS, groceryList, HABIT_IDEAS, HABIT_MODE_LABEL,
  HABIT_MODES, HABIT_WHEN_LABEL, HABIT_WHENS, habitGroups, habitState, MAX_OWN_PARTS, MEAL_LABEL, measure, mealNow, MEALS, newGrocery, newHabit, newMeal, newPlan, newPortion, newTick,
  planFor, PLANNER_LABEL, PLANNER_PARTS, portionsFor, scaled, UNITS, WATER_STEPS, waterToday, type ChallengeDays, type Grocery, type Habit, type HabitMode, type HabitTick,
  type HabitWhen, type Meal, type MealKind, type MealPlan, type Planner, type Portion, type Unit,
} from '../life'
import { AREA_LABEL, AREAS, formatRupees, latestVersions, localDay, newEntry, parseRupees, type Area, type Entry } from '../records'
import { ConfirmDialog } from './Confirm'

export interface LifeData {
  habits: Habit[]
  ticks: HabitTick[]
  portions: Portion[]
  meals: Meal[]
  groceries: Grocery[]
  plans: MealPlan[]
  planner: Planner
  entries: Entry[]
  limits: Limit[]
  photos: FileMeta[]
}
type Save = (r: BoardRecord) => Promise<void>
export interface LifeProps {
  data: LifeData
  now: Date
  onSave: Save
  onStore: (meta: FileMeta, chunks: FileChunk[], progress: (pct: number) => void) => Promise<void>
  onShow: (m: FileMeta) => void
}

const n = (v: number) => v.toLocaleString('en-IN')
const id = () => crypto.randomUUID()
const litres = (ml: number) => (ml >= 1000 ? `${n(Math.round(ml / 10) / 100)} L` : `${n(ml)} ml`)
const days = (k: number) => `${n(k)} ${k === 1 ? 'day' : 'days'}`
const shiftDay = (d: string, by: number) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + by); return localDay(x) }
const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
/** An empty box is "not given"; anything that is not a number is refused by the rules. */
const num = (v: string) => (v.trim() === '' ? undefined : Number(v))

/** The newest log of the day; of two in the same instant, the one added later. */
const lastOf = (logs: HealthLog[], kind: HealthLog['kind'], day: string) =>
  currentLogs(logs).filter((l) => l.kind === kind && l.day === day).reduce<HealthLog | undefined>((best, l) => (!best || l.created >= best.created ? l : best), undefined)

/** Runs a save and keeps what went wrong, in plain words. */
function useTry(): [string, (work: () => Promise<void> | void) => Promise<boolean>] {
  const [error, setError] = useState('')
  const run = async (work: () => Promise<void> | void) => {
    try {
      setError('')
      await work()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
      return false
    }
  }
  return [error, run]
}
const Wrong = ({ text }: { text: string }) => (text ? <p role="alert" className="error">{text}</p> : null)

function Bar({ value, goal, label }: { value: number; goal: number; label: string }) {
  const pct = Math.min(100, Math.round((value / goal) * 100))
  return (
    <div className="bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="bar-fill" style={{ width: `${pct}%` }} />
    </div>
  )
}

// ------------------------------------------------------------------ water and mood

export function WaterCard({ logs, targets, data, now, onSave }: Pick<LifeProps, 'data' | 'now' | 'onSave'> & { logs: HealthLog[]; targets: HealthTarget[] }) {
  const today = localDay(now)
  const { ml, goal } = waterToday(logs, targets, today)
  const last = lastOf(logs, 'water', today)
  const [other, setOther] = useState('')
  const [edit, setEdit] = useState(false)
  const [error, run] = useTry()
  const add = (value: number, note = '') => run(() => onSave(newHealthLog({ kind: 'water', day: today, value, note }, new Date(), id())))

  return (
    <section className="card stack" aria-labelledby="water-title">
      <div className="row">
        <h2 id="water-title">Water today</h2>
        <button className="ghost" aria-label="Customise water" onClick={() => setEdit(true)}>Customise</button>
      </div>
      <p className="big" aria-live="polite">{litres(ml)} <span className="muted life-of">of {litres(goal)}</span></p>
      <Bar value={ml} goal={goal} label="Water today" />
      <div className="chips">
        {WATER_STEPS.map((s) => <button key={s} className="chip" onClick={() => void add(s)}>+{s} ml</button>)}
        {portionsFor(data.portions, 'water').map((p) => (
          <button key={p.id} className="chip" onClick={() => void add(p.amount, p.name)}>{p.icon ? `${p.icon} ` : ''}{p.name} · {n(p.amount)} ml</button>
        ))}
        {last && <button className="chip life-undo" onClick={() => void run(() => onSave(removeLog(last, new Date())))}>Undo {n(last.value)} ml</button>}
      </div>
      <form className="inline-form" noValidate onSubmit={(e) => { e.preventDefault(); void add(num(other) ?? NaN).then((ok) => ok && setOther('')) }}>
        <label>
          Another amount (ml)
          <input inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value)} />
        </label>
        <button className="ghost">Add water</button>
      </form>
      <Wrong text={error} />
      {edit && <PortionsDialog use="water" portions={data.portions} onSave={onSave} onClose={() => setEdit(false)} />}
    </section>
  )
}

const MOODS = ['Very low', 'Low', 'Okay', 'Good', 'Very good']
const FACES = ['😞', '🙁', '😐', '🙂', '😄']

export function MoodCard({ logs, now, onSave }: { logs: HealthLog[]; now: Date; onSave: Save }) {
  const today = localDay(now)
  const last = lastOf(logs, 'mood', today)
  const [word, setWord] = useState('')
  const [error, run] = useTry()
  return (
    <section className="card stack" aria-labelledby="mood-title">
      <h2 id="mood-title">Mood now</h2>
      <p className="muted" aria-live="polite">{last ? `Last today: ${MOODS[last.value - 1]}${last.note ? `, ${last.note}` : ''}` : 'Not noted today.'}</p>
      <label>
        A word about it (optional)
        <input value={word} maxLength={60} placeholder="Calm, tired, excited…" onChange={(e) => setWord(e.target.value)} />
      </label>
      <div className="moods" role="group" aria-label="How is it?">
        {MOODS.map((m, i) => (
          <button key={m} className={last?.value === i + 1 ? 'mood on' : 'mood'} aria-pressed={last?.value === i + 1}
            onClick={() => void run(() => onSave(newHealthLog({ kind: 'mood', day: today, value: i + 1, note: word }, new Date(), id()))).then((ok) => ok && setWord(''))}>
            <span aria-hidden="true">{FACES[i]}</span>{m}
          </button>
        ))}
      </div>
      <Wrong text={error} />
    </section>
  )
}

// ------------------------------------------------------------------ my portions

const ICONS = ['', '🟢', '🔵', '🔴', '🟡', '⚪', '☕', '🥛', '🍱', '🥣', '🍎']

function PortionsDialog({ use, portions, onSave, onClose }: { use: Portion['use']; portions: Portion[]; onSave: Save; onClose: () => void }) {
  const mine = allPortions(portions, use)
  const [editing, setEditing] = useState<Portion | null>(null)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<Unit>(use === 'water' ? 'ml' : 'g')
  const [protein, setProtein] = useState('')
  const [kcal, setKcal] = useState('')
  const [icon, setIcon] = useState('')
  const [error, run] = useTry()

  function fill(p: Portion | null) {
    setEditing(p)
    setName(p?.name ?? '')
    setAmount(p ? String(p.amount) : '')
    setUnit(p?.unit ?? (use === 'water' ? 'ml' : 'g'))
    setProtein(p?.protein === undefined ? '' : String(p.protein))
    setKcal(p?.kcal === undefined ? '' : String(p.kcal))
    setIcon(p?.icon ?? '')
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    const f = { name, amount: num(amount) ?? NaN, unit, protein: num(protein), kcal: num(kcal), icon: icon || undefined }
    const ok = await run(() => onSave(editing ? changePortion(editing, f, new Date()) : newPortion({ use, ...f }, new Date(), id())))
    if (ok) fill(null)
  }
  /** Swap places with the one above. */
  const up = (i: number) => run(async () => {
    const a = mine[i], b = mine[i - 1]
    await onSave(changePortion(a, { order: b.order }, new Date()))
    await onSave(changePortion(b, { order: a.order === b.order ? b.order + 1 : a.order }, new Date()))
  })

  return (
    <ConfirmDialog open title={use === 'water' ? 'My bottles and mugs' : 'My portions'} onClose={onClose} actions={<button className="ghost" onClick={onClose}>Close</button>}>
      <p className="muted">They show as one-tap buttons. Changing one never changes what you already logged.</p>
      {mine.length > 0 && (
        <ul className="life-list">
          {mine.map((p, i) => (
            <li key={p.id}>
              <span className="grow">{p.icon ? `${p.icon} ` : ''}{p.name} · {measure(p.amount, p.unit)}{p.hidden && <span className="muted"> · hidden</span>}</span>
              {i > 0 && <button className="ghost" aria-label={`Move ${p.name} up`} onClick={() => void up(i)}>↑</button>}
              <button className="ghost" aria-label={`Edit ${p.name}`} onClick={() => fill(p)}>Edit</button>
              <button className="ghost" aria-label={`${p.hidden ? 'Show' : 'Hide'} ${p.name}`} onClick={() => void run(() => onSave(changePortion(p, { hidden: p.hidden ? undefined : true }, new Date())))}>{p.hidden ? 'Show' : 'Hide'}</button>
            </li>
          ))}
        </ul>
      )}
      <form className="stack" onSubmit={submit} noValidate aria-label={editing ? `Change ${editing.name}` : 'Add one'}>
        <div className="field-row">
          <label>Name<input value={name} maxLength={60} placeholder={use === 'water' ? 'Green tin bottle' : 'My steel tiffin'} onChange={(e) => setName(e.target.value)} /></label>
          <label>{use === 'water' ? 'Holds (ml)' : 'How much'}<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          {use === 'food' && <label>Unit<select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>}
          {use === 'food' && <label>Protein, g (optional)<input inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} /></label>}
          {use === 'food' && <label>kcal (optional)<input inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} /></label>}
          <label>Icon<select value={icon} onChange={(e) => setIcon(e.target.value)}>{ICONS.map((x) => <option key={x} value={x}>{x || 'None'}</option>)}</select></label>
        </div>
        <Wrong text={error} />
        <div className="chips">
          <button className="primary">{editing ? 'Save the change' : 'Add it'}</button>
          {editing && <button type="button" className="ghost" onClick={() => fill(null)}>Cancel</button>}
        </div>
      </form>
    </ConfirmDialog>
  )
}

// ------------------------------------------------------------------ the planner

export function PlannerButton({ planner, onSave }: { planner: Planner; onSave: Save }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="ghost life-plan" onClick={() => setOpen(true)}>Customise your planner</button>
      {open && <PlannerDialog planner={planner} onSave={onSave} onClose={() => setOpen(false)} />}
    </>
  )
}

function PlannerDialog({ planner, onSave, onClose }: { planner: Planner; onSave: Save; onClose: () => void }) {
  const [off, setOff] = useState(planner.off)
  const [own, setOwn] = useState(planner.own)
  const [name, setName] = useState('')
  const [error, run] = useTry()
  const addOwn = () => run(() => {
    // The rules check the name; nothing is saved until Save.
    setOwn(changePlanner(planner, { off, own: [...own, name] }, new Date()).own)
    setName('')
  })
  return (
    <ConfirmDialog open title="Customise your planner" onClose={onClose}
      actions={
        <>
          <button className="primary" onClick={() => void run(() => onSave(changePlanner(planner, { off, own }, new Date()))).then((ok) => ok && onClose())}>Save</button>
          <button className="ghost" onClick={onClose}>Cancel</button>
          <button className="ghost" onClick={() => { setOff(BASIC_PLANNER.off); setOwn(BASIC_PLANNER.own) }}>Back to basic</button>
        </>
      }>
      <p className="muted">Switch parts on or off. Nothing you wrote is lost when a part is off.</p>
      <fieldset className="life-parts">
        <legend className="visually-hidden">Parts</legend>
        {PLANNER_PARTS.map((p) => (
          <label key={p} className="check">
            <input type="checkbox" checked={!off.includes(p)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== p) : [...off, p])} />
            {PLANNER_LABEL[p]}
          </label>
        ))}
      </fieldset>
      <h3>Your own parts</h3>
      {own.length > 0 && (
        <ul className="life-list">
          {own.map((o) => <li key={o}><span className="grow">{o}</span><button className="ghost" aria-label={`Remove the part ${o}`} onClick={() => setOwn(own.filter((x) => x !== o))}>Remove</button></li>)}
        </ul>
      )}
      {own.length < MAX_OWN_PARTS && (
        <form className="inline-form" noValidate onSubmit={(e) => { e.preventDefault(); void addOwn() }}>
          <label>A new part<input value={name} maxLength={40} placeholder="Gym log" onChange={(e) => setName(e.target.value)} /></label>
          <button className="ghost">Add part</button>
        </form>
      )}
      <Wrong text={error} />
    </ConfirmDialog>
  )
}

// ------------------------------------------------------------------ habits

export function HabitsPart({ data, now, onSave }: LifeProps) {
  const today = localDay(now)
  const yesterday = shiftDay(today, -1)
  const [day, setDay] = useState<'today' | 'yesterday'>('today')
  const on = day === 'today' ? today : yesterday
  const groups = habitGroups(data.habits, data.planner)
  const archived = latest(data.habits).filter((h) => h.status === 'archived')
  const [error, run] = useTry()
  const any = groups.some((g) => g.habits.length)

  return (
    <>
      <div className="chips" role="group" aria-label="Day">
        <button aria-pressed={day === 'today'} className={day === 'today' ? 'chip primary' : 'chip'} onClick={() => setDay('today')}>Today</button>
        <button aria-pressed={day === 'yesterday'} className={day === 'yesterday' ? 'chip primary' : 'chip'} onClick={() => setDay('yesterday')}>Yesterday</button>
      </div>
      <Wrong text={error} />
      {!any && <p className="card muted">No habits yet. Pick an idea below or write your own.</p>}
      {groups.filter((g) => g.habits.length).map((g) => (
        <section key={g.title} className="card stack" aria-label={g.title}>
          <h2>{g.title}</h2>
          <ul className="life-list">
            {g.habits.map((h) => <HabitRow key={h.id} h={h} ticks={data.ticks} day={on} planner={data.planner} onSave={onSave} run={run} />)}
          </ul>
        </section>
      ))}
      <HabitForm planner={data.planner} today={today} onSave={onSave} />
      {archived.length > 0 && (
        <details className="card life-more">
          <summary>Put away ({archived.length})</summary>
          <ul className="life-list">
            {archived.map((h) => (
              <li key={h.id} id={`rec-${h.id}`}><span className="grow">{h.name}</span><button className="ghost" aria-label={`Bring back ${h.name}`} onClick={() => void run(() => onSave(changeHabit(h, { status: 'active' }, new Date())))}>Bring back</button></li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

function HabitRow({ h, ticks, day, planner, onSave, run }: { h: Habit; ticks: HabitTick[]; day: string; planner: Planner; onSave: Save; run: (w: () => Promise<void>) => Promise<boolean> }) {
  const s = habitState(h, ticks, day)
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(h.name)
  const [group, setGroup] = useState(groupOf(h))
  const tick = (done: boolean) => run(() => onSave(newTick(h.id, day, done, new Date(), id())))
  const slipped = h.mode === 'without' && ticks.filter((t) => t.habitId === h.id && t.day === day).sort((a, b) => a.created.localeCompare(b.created)).at(-1)?.done === false
  const notYet = day < h.start

  const line =
    h.mode === 'without' ? `${days(s.run)} without · next goal ${days(s.next!)} · longest ${days(s.best)}`
    : h.mode === 'daily' ? `${s.run ? `${days(s.run)} in a row` : 'Not started'}${s.best ? ` · best ${days(s.best)}` : ''}`
    : s.state === 'won' ? `Level ${s.level} done: all ${h.days} days`
    : s.state === 'over' ? `Over: ${s.count} of ${h.days} days done`
    : `Level ${s.level} · day ${s.day} of ${h.days} · ${s.count} done`
  const next = h.mode === 'challenge' && s.state !== 'running' ? (s.state === 'won' ? (CHALLENGES[CHALLENGES.indexOf(h.days!) + 1] ?? 30) : h.days!) : undefined

  return (
    <li id={`rec-${h.id}`} className="habit">
      <div className="habit-main">
        {h.mode === 'without' ? (
          <span className="habit-run" aria-hidden="true">{n(s.run)}</span>
        ) : (
          <label className="habit-box"><input type="checkbox" aria-label={h.name} checked={s.doneToday} disabled={notYet} onChange={(e) => void tick(e.target.checked)} /></label>
        )}
        <div className="grow">
          <p className="habit-name">{h.name}{h.mode !== 'daily' && <span className="tag"> {HABIT_MODE_LABEL[h.mode]}</span>}</p>
          <p className="muted small">{notYet ? `Starts ${dayName(h.start)}` : line}</p>
          {h.mode === 'challenge' && <Bar value={s.count!} goal={h.days!} label={`${h.name}: days done`} />}
        </div>
        {h.mode === 'without' && !notYet && (slipped
          ? <button className="ghost" aria-label={`Undo the slip: ${h.name}`} onClick={() => void tick(true)}>Undo slip</button>
          : <button className="ghost" aria-label={`I slipped: ${h.name}`} onClick={() => void tick(false)}>I slipped</button>)}
        <button className="ghost" aria-expanded={edit} aria-label={`Edit ${h.name}`} onClick={() => setEdit(!edit)}>Edit</button>
      </div>
      {next && (
        <button className="chip life-next" onClick={() => void run(async () => {
          await onSave(newHabit({ name: h.name, mode: 'challenge', when: h.when, part: h.part, start: localDay(new Date()), days: next as ChallengeDays, area: h.area }, new Date(), id()))
          await onSave(changeHabit(h, { status: 'archived' }, new Date()))
        })}>{s.state === 'won' ? `Start the ${next}-day challenge` : `Try the ${next} days again`}</button>
      )}
      {edit && (
        <form className="stack" noValidate aria-label={`Change ${h.name}`} onSubmit={(e) => { e.preventDefault(); void run(() => onSave(changeHabit(h, { name, ...fromGroup(group) }, new Date()))).then((ok) => ok && setEdit(false)) }}>
          <div className="field-row">
            <label>Name<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
            <GroupSelect value={group} planner={planner} onChange={setGroup} />
          </div>
          <div className="chips">
            <button className="primary">Save</button>
            <button type="button" className="ghost" onClick={() => void run(() => onSave(changeHabit(h, { status: 'archived' }, new Date())))}>Put it away</button>
          </div>
        </form>
      )}
    </li>
  )
}

/** One choice for the routine or the group: "when:morning", "part:Gym log". */
const groupOf = (h: Pick<Habit, 'when' | 'part'>) => (h.part ? `part:${h.part}` : `when:${h.when}`)
const fromGroup = (g: string): { when: HabitWhen; part: string | undefined } => (g.startsWith('part:') ? { when: 'any', part: g.slice(5) } : { when: g.slice(5) as HabitWhen, part: undefined })

function GroupSelect({ value, planner, onChange }: { value: string; planner: Planner; onChange: (v: string) => void }) {
  const parts = [...(planner.off.includes('study') ? [] : [PLANNER_LABEL.study]), ...planner.own]
  if (value.startsWith('part:') && !parts.includes(value.slice(5))) parts.push(value.slice(5))
  return (
    <label>
      Group
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {HABIT_WHENS.map((w) => <option key={w} value={`when:${w}`}>{HABIT_WHEN_LABEL[w]}</option>)}
        {parts.map((p) => <option key={p} value={`part:${p}`}>{p}</option>)}
      </select>
    </label>
  )
}

function HabitForm({ planner, today, onSave }: { planner: Planner; today: string; onSave: Save }) {
  const [name, setName] = useState('')
  const [mode, setMode] = useState<HabitMode>('daily')
  const [length, setLength] = useState<ChallengeDays>(7)
  const [group, setGroup] = useState('when:any')
  const [start, setStart] = useState(today)
  const [area, setArea] = useState<Area>('personal')
  const [error, run] = useTry()

  async function submit(e: FormEvent) {
    e.preventDefault()
    const ok = await run(() => onSave(newHabit({ name, mode, ...fromGroup(group), start, days: length, area }, new Date(), id())))
    if (ok) setName('')
  }
  return (
    <form className="card stack" onSubmit={submit} noValidate aria-labelledby="habit-new">
      <h2 id="habit-new">New habit</h2>
      <div className="chips" role="group" aria-label="Ideas">
        {HABIT_IDEAS.map((i) => (
          <button key={i.name} type="button" className="chip" onClick={() => { setName(i.name); setMode(i.mode); setGroup(`when:${i.when ?? 'any'}`); if (i.days) setLength(i.days) }}>{i.name}</button>
        ))}
      </div>
      <div className="field-row life-pairs">
        <label className="life-wide">Name<input value={name} maxLength={80} placeholder="Walk 30 minutes" onChange={(e) => setName(e.target.value)} /></label>
        <label>Kind<select value={mode} onChange={(e) => setMode(e.target.value as HabitMode)}>{HABIT_MODES.map((m) => <option key={m} value={m}>{HABIT_MODE_LABEL[m]}</option>)}</select></label>
        {mode === 'challenge' && <label>Length<select value={length} onChange={(e) => setLength(Number(e.target.value) as ChallengeDays)}>{CHALLENGES.map((d, i) => <option key={d} value={d}>{`${d} days (level ${i + 1})`}</option>)}</select></label>}
        <GroupSelect value={group} planner={planner} onChange={setGroup} />
        <label>{mode === 'without' ? 'Since' : 'Start'}<input type="date" value={start} max={mode === 'without' ? today : undefined} onChange={(e) => setStart(e.target.value)} /></label>
        <label>Area<select value={area} onChange={(e) => setArea(e.target.value as Area)}>{AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}</select></label>
      </div>
      <Wrong text={error} />
      <button className="primary">Add habit</button>
    </form>
  )
}

// ------------------------------------------------------------------ food

export function FoodPart({ data, now, onSave, onStore, onShow, targets }: LifeProps & { targets: HealthTarget[] }) {
  const today = localDay(now)
  const [day, setDay] = useState(today)
  const { meals, protein, kcal, goal } = foodToday(data.meals, targets, day)
  const [edit, setEdit] = useState<Meal | null>(null)
  const [customise, setCustomise] = useState(false)
  const [ask, setAsk] = useState<Meal | null>(null)
  const [error, run] = useTry()
  const money = latestVersions(data.entries)
  const cost = (m: Meal) => (m.spendId ? money.find((e) => e.id === m.spendId)?.amount : undefined)
  const mine = portionsFor(data.portions, 'food')

  return (
    <>
      <section className="card stack" aria-labelledby="food-title">
        <div className="row">
          <h2 id="food-title">{day === today ? 'Food today' : `Food on ${dayName(day)}`}</h2>
          <label className="life-day"><span className="visually-hidden">Show the day</span><input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
        </div>
        <p className="big">{n(protein)} g <span className="muted life-of">protein of {n(goal)} g{kcal ? ` · ${n(kcal)} kcal` : ''}</span></p>
        <Bar value={protein} goal={goal} label="Protein" />
        {mine.length > 0 && (
          <div className="chips" role="group" aria-label="My portions">
            {mine.map((p) => (
              <button key={p.id} className="chip" onClick={() => void run(() => onSave(newMeal({ day, meal: mealNow(now), text: p.name, place: 'home', area: 'personal', ...scaled(p, p.amount) }, new Date(), id())))}>
                {p.icon ? `${p.icon} ` : ''}+ {p.name} · {measure(p.amount, p.unit)}
              </button>
            ))}
          </div>
        )}
        {meals.length ? (
          <ul className="life-list">
            {meals.map((m) => {
              const photo = m.photoId ? data.photos.find((f) => f.id === m.photoId) : undefined
              const paid = cost(m)
              return (
                <li key={m.id} id={`rec-${m.id}`} className="meal">
                  {photo?.thumb && <button className="meal-pic" aria-label={`See the photo of ${m.text}`} onClick={() => onShow(photo)}><img src={photo.thumb} alt="" /></button>}
                  <div className="grow">
                    <p className="habit-name"><span className="tag">{MEAL_LABEL[m.meal]}</span> {m.text}</p>
                    <p className="muted small">
                      {[m.amount !== undefined && measure(m.amount, m.unit), m.protein !== undefined && `${n(m.protein)} g protein`, m.kcal !== undefined && `${n(m.kcal)} kcal`, m.place === 'home' ? 'Home' : 'Outside', paid !== undefined && formatRupees(paid), AREA_LABEL[m.area], m.note].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="life-acts">
                  <button className="ghost" aria-label={`Edit ${m.text}`} onClick={() => setEdit(m)}>Edit</button>
                  <button className="ghost" aria-label={`Remove ${m.text}`} onClick={() => (m.spendId ? setAsk(m) : void run(() => onSave(changeMeal(m, { removed: true }, new Date()))))}>Remove</button>
                  </span>
                </li>
              )
            })}
          </ul>
        ) : <p className="muted">Nothing written for this day.</p>}
        <Wrong text={error} />
      </section>
      <MealForm key={edit?.id ?? 'new'} edit={edit} day={day} data={data} now={now} onSave={onSave} onStore={onStore} onDone={() => setEdit(null)} onCustomise={() => setCustomise(true)} />
      {customise && <PortionsDialog use="food" portions={data.portions} onSave={onSave} onClose={() => setCustomise(false)} />}
      <ConfirmDialog open={!!ask} title={`Remove ${ask?.text ?? ''}?`} onClose={() => setAsk(null)}
        actions={<><button className="primary" onClick={() => { const m = ask!; setAsk(null); void run(() => onSave(changeMeal(m, { removed: true }, new Date()))) }}>Remove the food</button><button className="ghost" onClick={() => setAsk(null)}>Keep it</button></>}>
        <p>The money you spent stays in Finance.</p>
      </ConfirmDialog>
    </>
  )
}

interface Base { amount: number; unit: Unit; protein?: number; kcal?: number }

function MealForm({ edit, day, data, now, onSave, onStore, onDone, onCustomise }: Omit<LifeProps, 'onShow'> & { edit: Meal | null; day: string; onDone: () => void; onCustomise: () => void }) {
  const [meal, setMeal] = useState<MealKind>(edit?.meal ?? mealNow(now))
  const [what, setWhat] = useState(edit?.text ?? '')
  const [amount, setAmount] = useState(edit?.amount === undefined ? '' : String(edit.amount))
  const [unit, setUnit] = useState<Unit>(edit?.unit ?? 'g')
  const [protein, setProtein] = useState(edit?.protein === undefined ? '' : String(edit.protein))
  const [kcal, setKcal] = useState(edit?.kcal === undefined ? '' : String(edit.kcal))
  const [place, setPlace] = useState<Meal['place']>(edit?.place ?? 'home')
  const [area, setArea] = useState<Area>(edit?.area ?? 'personal')
  const [note, setNote] = useState(edit?.note ?? '')
  const [cost, setCost] = useState('')
  const [necessary, setNecessary] = useState<'' | 'yes' | 'no'>('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  /** A food that was picked: another amount of it changes protein and kcal too. */
  const [base, setBase] = useState<Base | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, run] = useTry()
  const title = useRef<HTMLHeadingElement>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => { if (edit) { title.current?.scrollIntoView({ block: 'center' }); title.current?.focus() } }, [edit])

  function pick(name: string, f: Base) {
    setWhat(name)
    setBase(f)
    setAmount(String(f.amount))
    setUnit(f.unit)
    setProtein(f.protein === undefined ? '' : String(f.protein))
    setKcal(f.kcal === undefined ? '' : String(f.kcal))
  }
  function amountTo(v: string) {
    setAmount(v)
    const k = num(v)
    if (!base || !k || !(k > 0)) return
    const s = scaled(base, k)
    setProtein(s.protein === undefined ? '' : String(s.protein))
    setKcal(s.kcal === undefined ? '' : String(s.kcal))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const ok = await run(async () => {
      const at = new Date()
      const f = { day, meal, text: what, place, area, amount: num(amount), unit: num(amount) === undefined ? undefined : unit, protein: num(protein), kcal: num(kcal), note }
      // Checked before anything is saved, so a wrong number never leaves a lone spend behind.
      const m = newMeal(f, at, id())
      let spend: Entry | undefined
      if (cost.trim()) {
        const paise = parseRupees(cost)
        if (paise === null) throw new Error('Enter the cost in rupees, like 250 or 99.50.')
        if (!necessary) throw new Error('Was the spend necessary? Choose yes or no.')
        const broken = overLimits(latestVersions(data.entries), data.limits, day.slice(0, 7), { category: 'food', amount: paise })
        setWarnings(broken)
        if (broken.length && !reason.trim()) throw new Error('This breaks a limit. Write why, then save again.')
        spend = newEntry({ area, kind: 'spend', day, text: m.text, amount: paise, category: 'food', necessary: necessary === 'yes', ...(broken.length ? { overReason: reason.trim() } : {}) }, at, id())
      }
      let photoId = edit?.photoId
      if (photo) {
        const p = await mealPhoto(photo)
        const { meta, chunks } = await newFile({ kind: 'photo', name: `${m.text.slice(0, 60)}.jpg`, mime: 'image/jpeg', bytes: p.bytes, day, thumb: p.thumb }, at, id)
        await onStore(meta, chunks, () => {})
        photoId = meta.id
      }
      if (spend) await onSave(spend)
      const links = { spendId: spend?.id ?? edit?.spendId, photoId }
      await onSave(edit ? changeMeal(edit, { ...f, text: m.text, note: m.note, ...links }, at) : newMeal({ ...f, ...links }, at, m.id))
    })
    setBusy(false)
    if (!ok) return
    for (const clear of [setWhat, setAmount, setProtein, setKcal, setNote, setCost, setReason]) clear('')
    setPlace('home')
    setNecessary('')
    setWarnings([])
    setBase(null)
    setPhoto(null)
    if (file.current) file.current.value = ''
    onDone()
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-labelledby="meal-title">
      <div className="row">
        <h2 id="meal-title" ref={title} tabIndex={-1}>{edit ? `Change ${edit.text}` : 'What did you eat?'}</h2>
        {!edit && <button type="button" className="ghost" aria-label="Customise my portions" onClick={onCustomise}>Customise</button>}
      </div>
      <div className="chips" role="group" aria-label="Meal">
        {MEALS.map((m) => <button key={m} type="button" aria-pressed={meal === m} className={meal === m ? 'chip primary' : 'chip'} onClick={() => setMeal(m)}>{MEAL_LABEL[m]}</button>)}
      </div>
      {!edit && (
        <details className="life-more">
          <summary>Common foods (rough guides)</summary>
          <div className="chips life-foods">
            {FOODS.map((f) => <button key={f.name} type="button" className="chip" onClick={() => pick(f.name, f)}>{f.name} · {measure(f.amount, f.unit)}</button>)}
          </div>
        </details>
      )}
      <div className="field-row life-pairs">
        <label className="life-wide">What<input value={what} maxLength={200} placeholder="Dal, rice and salad" onChange={(e) => { setWhat(e.target.value); setBase(null) }} /></label>
        <label>How much (optional)<input inputMode="decimal" value={amount} onChange={(e) => amountTo(e.target.value)} /></label>
        <label>Unit<select value={unit} onChange={(e) => { setUnit(e.target.value as Unit); setBase(null) }}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
        <label>Protein, g (optional)<input inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} /></label>
        <label>kcal (optional)<input inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} /></label>
      </div>
      <div className="field-row life-pairs">
        <label>Where<select value={place} onChange={(e) => setPlace(e.target.value as Meal['place'])}><option value="home">Home</option><option value="outside">Outside</option></select></label>
        <label>Area<select value={area} onChange={(e) => setArea(e.target.value as Area)}>{AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}</select></label>
        {!edit?.spendId && <label>Cost, ₹ (optional)<input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></label>}
        {cost.trim() !== '' && <label>Necessary?<select value={necessary} onChange={(e) => setNecessary(e.target.value as '' | 'yes' | 'no')}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select></label>}
      </div>
      {cost.trim() !== '' && <p className="muted small">The cost is saved once and shows in Finance as a food spend.</p>}
      {warnings.length > 0 && (
        <label>{warnings.join(' ')} Why spend it?<input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>
      )}
      <div className="field-row">
        <label>Note (optional)<input value={note} maxLength={2000} placeholder="How did it feel?" onChange={(e) => setNote(e.target.value)} /></label>
        <label>Photo (optional)<input ref={file} type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
      </div>
      {photo && <p className="muted small">The photo is made smaller and locked on this device before it syncs.</p>}
      <Wrong text={error} />
      <div className="chips">
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : edit ? 'Save the change' : 'Add food'}</button>
        {edit && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
      </div>
    </form>
  )
}

// ------------------------------------------------------------------ groceries and the week's meals

export function GroceriesPart({ data, now, onSave }: LifeProps) {
  const on = (p: 'groceries' | 'mealPlan') => !data.planner.off.includes(p)
  return (
    <>
      {on('groceries') && <GroceryCard groceries={data.groceries} onSave={onSave} />}
      {on('mealPlan') && <WeekMeals plans={data.plans} now={now} onSave={onSave} />}
    </>
  )
}

function GroceryCard({ groceries, onSave }: { groceries: Grocery[]; onSave: Save }) {
  const list = groceryList(groceries)
  const got = list.filter((g) => g.got)
  const [what, setWhat] = useState('')
  const [qty, setQty] = useState('')
  const [error, run] = useTry()
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (await run(() => onSave(newGrocery(what, qty, new Date(), id())))) { setWhat(''); setQty('') }
  }
  return (
    <section className="card stack" aria-labelledby="groc-title">
      <div className="row">
        <h2 id="groc-title">Groceries</h2>
        <span className="muted">{list.length - got.length} to buy</span>
      </div>
      <form className="inline-form" noValidate onSubmit={submit}>
        <label>What to buy<input value={what} maxLength={120} placeholder="Milk" onChange={(e) => setWhat(e.target.value)} /></label>
        <label>How much (optional)<input value={qty} maxLength={40} placeholder="2 L" onChange={(e) => setQty(e.target.value)} /></label>
        <button className="primary">Add</button>
      </form>
      <Wrong text={error} />
      {list.length > 0 && (
        <ul className="life-list">
          {list.map((g) => (
            <li key={g.id} id={`rec-${g.id}`}>
              <label className="check grow">
                <input type="checkbox" checked={g.got} onChange={(e) => void run(() => onSave(changeGrocery(g, { got: e.target.checked }, new Date())))} />
                <span className={g.got ? 'life-got' : undefined}>{g.text}{g.qty && <span className="muted"> · {g.qty}</span>}</span>
              </label>
              <button className="ghost" aria-label={`Remove ${g.text}`} onClick={() => void run(() => onSave(changeGrocery(g, { removed: true }, new Date())))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      {got.length > 0 && <button className="ghost life-plan" onClick={() => void run(async () => { for (const g of got) await onSave(changeGrocery(g, { removed: true }, new Date())) })}>Clear what I got</button>}
    </section>
  )
}

function WeekMeals({ plans, now, onSave }: { plans: MealPlan[]; now: Date; onSave: Save }) {
  const today = localDay(now)
  const monday = shiftDay(today, -((now.getDay() + 6) % 7))
  const [week, setWeek] = useState(0)
  const [error, run] = useTry()
  const list = Array.from({ length: 7 }, (_, i) => shiftDay(monday, week * 7 + i))
  return (
    <section className="card stack" aria-labelledby="week-title">
      <div className="row">
        <h2 id="week-title">Meals for the week</h2>
        <div className="chips" role="group" aria-label="Week">
          <button className={week === 0 ? 'chip primary' : 'chip'} aria-pressed={week === 0} onClick={() => setWeek(0)}>This week</button>
          <button className={week === 1 ? 'chip primary' : 'chip'} aria-pressed={week === 1} onClick={() => setWeek(1)}>Next week</button>
        </div>
      </div>
      <p className="muted small">Write in a box and leave it: it is saved.</p>
      <Wrong text={error} />
      <div className="week-meals">
        {list.map((d) => (
          <fieldset key={d} className={d === today ? 'week-day now' : 'week-day'}>
            <legend>{dayName(d)}{d === today && ' · today'}</legend>
            {MEALS.map((m) => {
              const was = planFor(plans, d, m)
              return (
                <label key={m} id={`rec-plan-${d}-${m}`}>
                  {MEAL_LABEL[m]}
                  <PlanBox key={was} was={was} onKeep={(t) => run(() => onSave(newPlan(d, m, t, new Date(), id())))} label={`${MEAL_LABEL[m]}, ${dayName(d)}`} />
                </label>
              )
            })}
          </fieldset>
        ))}
      </div>
    </section>
  )
}

function PlanBox({ was, label, onKeep }: { was: string; label: string; onKeep: (t: string) => Promise<boolean> }): ReactNode {
  const [v, setV] = useState(was)
  return (
    <input value={v} aria-label={label} maxLength={120} onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={() => { if (v.trim() !== was) void onKeep(v) }} />
  )
}
