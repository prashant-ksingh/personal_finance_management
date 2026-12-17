import { useState, type FormEvent } from 'react'
import type { BoardRecord } from '../decisions'
import type { BoardDoc } from '../search-docs'
import {
  currentLogs,
  currentTargets,
  HEALTH_KINDS,
  HEALTH_LABEL,
  HEALTH_UNIT,
  newHealthLog,
  newHealthTarget,
  shortfalls,
  TARGET_LABEL,
  TARGETS,
  weekSummary,
  weightTrend,
  type HealthKind,
  type HealthLog,
  type HealthTarget,
  type TargetKind,
} from '../health'
import { localDay, MAX_TEXT } from '../records'
import { FoodPart, GroceriesPart, HabitsPart, MoodCard, PlannerButton, WaterCard, type LifeData, type LifeProps } from './Life'
import { UsagePart, type UsageProps } from './Usage'

interface Props {
  logs: HealthLog[]
  targets: HealthTarget[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
  life: LifeData
  usage: Pick<UsageProps, 'usage' | 'limits'>
  onStore: LifeProps['onStore']
  onShow: LifeProps['onShow']
  /** A search result that was opened: its part is shown. */
  find?: BoardDoc | null
}

const PARTS = ['health', 'habits', 'food', 'groceries', 'screen'] as const
type Part = (typeof PARTS)[number]
const PART_LABEL: Record<Part, string> = { health: 'Health', habits: 'Habits', food: 'Food', groceries: 'Groceries & meals', screen: 'Screen time' }
const PART_OF: Record<string, Part> = { Habit: 'habits', Food: 'food', Grocery: 'groceries', 'Meal plan': 'groceries', 'Screen-time limit': 'screen' }
const partOf = (d: BoardDoc | null | undefined): Part => (d?.tab === 'health' && PART_OF[d.type]) || 'health'

const n = (v: number) => v.toLocaleString('en-IN')
const niceDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

export function Health(props: Props) {
  const { life, find, now, onSave } = props
  const [part, setPart] = useState<Part>(partOf(find))
  const [seen, setSeen] = useState(find)
  if (find !== seen) {
    setSeen(find)
    if (find?.tab === 'health') setPart(partOf(find))
  }
  const off = life.planner.off
  const shown = PARTS.filter((p) => !(p === 'food' && off.includes('food')) && !(p === 'groceries' && off.includes('groceries') && off.includes('mealPlan')))
  const at = shown.includes(part) ? part : 'health'
  const rest: LifeProps = { data: life, now, onSave, onStore: props.onStore, onShow: props.onShow }
  return (
    <main className="home">
      <div className="life-head">
        <nav className="chips" aria-label="Parts of Health">
          {shown.map((p) => <button key={p} className={p === at ? 'chip primary' : 'chip'} aria-current={p === at ? 'page' : undefined} onClick={() => setPart(p)}>{PART_LABEL[p]}</button>)}
        </nav>
        <PlannerButton planner={life.planner} onSave={onSave} />
      </div>
      {at === 'health' && <Body {...props} />}
      {at === 'habits' && <HabitsPart {...rest} />}
      {at === 'food' && <FoodPart {...rest} targets={props.targets} />}
      {at === 'groceries' && <GroceriesPart {...rest} />}
      {at === 'screen' && <UsagePart {...props.usage} now={now} onSave={onSave} />}
    </main>
  )
}

function Body({ logs, targets, now, onSave, life }: Props) {
  const week = weekSummary(logs, now)
  const target = currentTargets(targets)
  const short = shortfalls(logs, targets, now)
  const weight = weightTrend(logs, now)
  const recent = [...currentLogs(logs)].sort((a, b) => b.day.localeCompare(a.day) || b.created.localeCompare(a.created)).slice(0, 20)

  return (
    <>
      {short.length > 0 && (
        <p className="card pushback" role="status">
          <strong>Behind this week.</strong> {short.join(' ')}
        </p>
      )}
      <section className="summary health-summary" aria-label="This week">
        <Stat title="Workouts this week" value={n(week.workouts)} sub={`${n(week.workoutMinutes)} minutes${target.workouts ? ` · target ${n(target.workouts)}` : ''}`} />
        <Stat title="Steps a day" value={n(week.stepsPerDay)} sub={`${n(week.steps)} this week${target.stepsPerDay ? ` · target ${n(target.stepsPerDay)}` : ''}`} />
        <Stat title="Sleep a night" value={week.sleepAverage === null ? '—' : `${week.sleepAverage} h`} sub={`${week.sleepNights} night${week.sleepNights === 1 ? '' : 's'} logged${target.sleepHours ? ` · target ${target.sleepHours} h` : ''}`} />
        <Stat
          title="Weight"
          value={weight ? `${weight.latest} kg` : '—'}
          sub={weight ? `${niceDay(weight.day)}${weight.change30 !== null ? ` · ${weight.change30 > 0 ? '+' : ''}${weight.change30} kg in 30 days` : ''}` : 'Not logged yet'}
        />
      </section>
      <div className="life-two">
        {!life.planner.off.includes('water') && <WaterCard logs={logs} targets={targets} data={life} now={now} onSave={onSave} />}
        {!life.planner.off.includes('mood') && <MoodCard logs={logs} now={now} onSave={onSave} />}
      </div>
      <LogForm now={now} onSave={onSave} />
      <section className="card stack" aria-labelledby="recent-title">
        <h2 id="recent-title">Recent</h2>
        {recent.length ? (
          <ul className="spends">
            {recent.map((l) => (
              <li key={l.id} id={`rec-${l.id}`}>
                <time>{niceDay(l.day)}</time>
                <span className="tag">{HEALTH_LABEL[l.kind]}</span>
                <span className="text">{n(l.value)} {HEALTH_UNIT[l.kind]}</span>
                {(l.note || l.from) && <span className="muted">{[l.note, l.from && 'counted by the phone'].filter(Boolean).join(' · ')}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nothing logged yet.</p>
        )}
      </section>
      <TargetForm onSave={onSave} />
    </>
  )
}

function Stat({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <article className="card">
      <h2>{title}</h2>
      <p className="big">{value}</p>
      <p className="muted">{sub}</p>
    </article>
  )
}

function LogForm({ now, onSave }: { now: Date; onSave: Props['onSave'] }) {
  const [kind, setKind] = useState<HealthKind>('workout')
  const [day, setDay] = useState(localDay(now))
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const l = newHealthLog({ kind, day, value: value.trim() === '' ? NaN : Number(value), note }, new Date(), crypto.randomUUID())
      setError('')
      await onSave(l)
      setValue('')
      setNote('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="log-title" noValidate>
      <h2 id="log-title">Log</h2>
      <div className="field-row">
        <label>
          What
          <select value={kind} onChange={(e) => setKind(e.target.value as HealthKind)}>
            {HEALTH_KINDS.map((k) => <option key={k} value={k}>{HEALTH_LABEL[k]}</option>)}
          </select>
        </label>
        <label>
          {`Amount (${HEALTH_UNIT[kind]})`}
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <label>
          Day
          <input type="date" value={day} max={localDay(now)} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>
      <label>
        Note (optional)
        <input value={note} maxLength={MAX_TEXT} placeholder="Chest and back, 5 km round the lake…" onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary">Log it</button>
    </form>
  )
}

function TargetForm({ onSave }: { onSave: Props['onSave'] }) {
  const [target, setTarget] = useState<TargetKind | ''>('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!target) return setError('Choose a target.')
    try {
      const t = newHealthTarget(target, Number(amount), new Date(), crypto.randomUUID())
      setError('')
      await onSave(t)
      setTarget('')
      setAmount('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <form className="card inline-form" onSubmit={submit} noValidate aria-label="Set a weekly target">
      <label>
        Target
        <select value={target} onChange={(e) => setTarget(e.target.value as TargetKind | '')}>
          <option value="">Choose…</option>
          {TARGETS.map((t) => <option key={t} value={t}>{TARGET_LABEL[t]}</option>)}
        </select>
      </label>
      <label>
        Amount
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <button className="primary">Set target</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}
