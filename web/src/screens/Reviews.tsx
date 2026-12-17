import { useState, type FormEvent } from 'react'
import { latest, statusOf, type BoardRecord, type Decision } from '../decisions'
import { byCategory, currentLimits, type Limit } from '../finance'
import { shortfalls, type HealthLog, type HealthTarget } from '../health'
import { dueForContact, type Contact, type Person } from '../people'
import { explainBehind, isBehind, type Project } from '../projects'
import { AREA_LABEL, AREAS, CATEGORY_LABEL, formatRupees, latestVersions, localDay, MAX_TEXT, moneyLeft, scheduleFor, type Area, type Entry, type NewEntry } from '../records'
import { current, finish, markAbsent, newReview, overdue, PERIOD_LABEL, PERIODS, periodBounds, reschedule, start, latestReviews, type Period, type Review,
  reviewStreak,
} from '../reviews'
import type { WeeklyData } from '../weekly'
import type { View } from './Shell'
import type { TopRow } from '../on-top'
import { SitdownPart } from './Sitdown'

export interface ReviewData {
  entries: Entry[]
  limits: Limit[]
  decisions: Decision[]
  projects: Project[]
  people: Person[]
  contacts: Contact[]
  health: HealthLog[]
  healthTargets: HealthTarget[]
}

interface Props {
  reviews: Review[]
  data: ReviewData
  weekly: WeeklyData
  /** What to do this week, each opening its record. */
  todo?: TopRow[]
  onOpen?: (go: NonNullable<TopRow['go']>) => void
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
  onAdd: (e: NewEntry) => Promise<void>
  onGo: (v: View) => void
}

const time = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
const tomorrowOf = (now: Date) => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12))

export function Reviews({ reviews, data, weekly, todo, onOpen, now, onSave, onAdd, onGo }: Props) {
  const [sitting, setSitting] = useState(false)
  const streak = reviewStreak(reviews, now)
  const missed = latestReviews(reviews).filter((r) => overdue(r, now)).sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
  const absent = latestReviews(reviews).filter((r) => r.status === 'absent').sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))

  return (
    <main className="home">
      <nav className="chips" aria-label="Parts of Reviews">
        <button className={sitting ? 'chip' : 'chip primary'} aria-current={sitting ? undefined : 'page'} onClick={() => setSitting(false)}>Reviews</button>
        <button className={sitting ? 'chip primary' : 'chip'} aria-current={sitting ? 'page' : undefined} onClick={() => setSitting(true)}>Weekly sit-down</button>
      </nav>
      {sitting && <SitdownPart data={weekly} now={now} todo={todo} onGo={onGo} onOpen={onOpen} />}
      {/* Kept while the sit-down is open, so words typed in a review are still there afterwards. */}
      <div style={{ display: sitting ? 'none' : 'contents' }}>
      {streak > 1 && <p className="muted" role="note">{streak} evening reviews in a row.</p>}
      {missed.map((r) => <Missed key={r.id} r={r} onSave={onSave} />)}
      {PERIODS.map((p) => (
        <ReviewCard key={p} period={p} r={current(reviews, p, now)} data={data} now={now} onSave={onSave} onAdd={onAdd} onGo={onGo} />
      ))}
      {absent.length > 0 && (
        <details className="card closed">
          <summary>Absent ({absent.length})</summary>
          <ul className="spends">
            {absent.map((r) => (
              <li key={r.id}>
                <span className="tag">{PERIOD_LABEL[r.period]}</span>
                <span className="text">{r.key}</span>
                <span className="reason">Reason: {r.absentReason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      </div>
    </main>
  )
}

function Missed({ r, onSave }: { r: Review; onSave: Props['onSave'] }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  return (
    <form
      className="card pushback"
      noValidate
      aria-label={`Missed ${PERIOD_LABEL[r.period]}`}
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await onSave(markAbsent(r, reason, new Date()))
        } catch (err) {
          setError(err instanceof Error ? err.message : 'It was not saved.')
        }
      }}
    >
      <p><strong>Missed:</strong> {PERIOD_LABEL[r.period]} ({r.key}). Its period is over; it can only be marked Absent, with the reason.</p>
      <label>
        Why did it not happen?
        <textarea rows={2} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="ghost warn">Mark absent</button>
    </form>
  )
}

function ReviewCard({ period, r: saved, data, now, onSave, onAdd, onGo }: { period: Period; r: Review | undefined } & Omit<Props, 'reviews' | 'weekly' | 'todo' | 'onOpen'>) {
  // Until it is acted on, the review is only shown at its default time.
  const [draftId] = useState(() => crypto.randomUUID())
  const r = saved ?? newReview(period, now, draftId)
  const [mode, setMode] = useState<'none' | 'move' | 'absent'>('none')
  const [to, setTo] = useState(toLocalInput(r.scheduledAt))
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  async function act(make: () => Review) {
    setError('')
    try {
      await onSave(make())
      setMode('none')
      setReason('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It was not saved.')
    }
  }

  const status =
    r.status === 'done' ? `Done ${r.finishedAt ? time(r.finishedAt) : ''}` :
    r.status === 'absent' ? 'Absent' :
    r.status === 'open' ? 'Open now' : `Scheduled ${time(r.scheduledAt)}`
  const id = `review-${period}`

  return (
    <article className={r.status === 'open' ? 'card review open' : 'card review'} aria-labelledby={id}>
      <div className="decision-head">
        <span className={r.status === 'open' ? 'status binding' : 'status'}>{status}</span>
        {r.moves.length > 0 && <span className="tag">Moved {r.moves.length} time{r.moves.length === 1 ? '' : 's'}</span>}
      </div>
      <h2 id={id} className="review-title">{PERIOD_LABEL[period]}</h2>
      {r.status === 'done' && r.conclusion && <p className="muted">Conclusion: {r.conclusion}</p>}
      {r.status === 'absent' && <p className="muted">Reason: {r.absentReason}</p>}

      {r.status === 'scheduled' && mode === 'none' && (
        <div className="decision-actions">
          <button className="primary" onClick={() => act(() => start(r, new Date()))}>Start {PERIOD_LABEL[period].toLowerCase()}</button>
          <button className="ghost" onClick={() => setMode('move')}>Move</button>
          <button className="ghost" onClick={() => setMode('absent')}>Mark absent</button>
        </div>
      )}
      {mode === 'move' && (
        <form
          className="inline-form"
          noValidate
          aria-label={`Move the ${PERIOD_LABEL[period].toLowerCase()}`}
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            act(() => reschedule(r, new Date(to), new Date()))
          }}
        >
          <label>
            New time (within {periodText(r)})
            <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button className="primary">Move it</button>
          <button type="button" className="ghost" onClick={() => setMode('none')}>Cancel</button>
        </form>
      )}
      {mode === 'absent' && (
        <form
          className="stack"
          noValidate
          aria-label={`Mark the ${PERIOD_LABEL[period].toLowerCase()} absent`}
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            act(() => markAbsent(r, reason, new Date()))
          }}
        >
          <label>
            Why can it not happen in its period?
            <textarea rows={2} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="decision-actions">
            <button className="ghost warn">Mark absent</button>
            <button type="button" className="ghost" onClick={() => setMode('none')}>Cancel</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="error">{error}</p>}

      {r.status === 'open' && <Agenda r={r} data={data} now={now} onSave={onSave} onAdd={onAdd} onGo={onGo} />}
    </article>
  )
}

function periodText(r: Review): string {
  const { start: s, end } = periodBounds(r.period, r.key)
  const last = new Date(end.getTime() - 1)
  const d = (x: Date) => x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  return r.period === 'evening' ? 'today' : `${d(s)} – ${d(last)}`
}

function Agenda({ r, data, now, onSave, onAdd, onGo }: { r: Review; data: ReviewData; now: Date; onSave: Props['onSave']; onAdd: Props['onAdd']; onGo: Props['onGo'] }) {
  const { start: s, end } = periodBounds(r.period, r.key)
  const from = localDay(s)
  const to = localDay(new Date(end.getTime() - 1))
  const entries = latestVersions(data.entries)
  const inPeriod = entries.filter((e) => e.day >= from && e.day <= to && e.kind !== 'budget')
  const spends = inPeriod.filter((e) => e.kind === 'spend')
  const spent = spends.reduce((t, e) => t + (e.amount ?? 0), 0)
  const decisions = latest(data.decisions)
  const binding = decisions.filter((d) => statusOf(d, now) === 'binding')
  const cooling = decisions.filter((d) => statusOf(d, now) === 'cooling')
  const madeHere = decisions.filter((d) => d.startedAt.slice(0, 10) >= from)
  const behind = latest(data.projects).filter((p) => isBehind(p, now))
  const due = latest(data.people).filter((p) => p.status === 'active' && dueForContact(p, data.contacts, now))
  const health = shortfalls(data.health, data.healthTargets, now)
  const month = localDay(now).slice(0, 7)
  const money = moneyLeft(data.entries, month)

  const tomorrow = tomorrowOf(now)
  const plan = scheduleFor(data.entries, tomorrow)
  const [approved, setApproved] = useState(false)
  const [conclusion, setConclusion] = useState('')
  const [error, setError] = useState('')

  async function done(e: FormEvent) {
    e.preventDefault()
    if (r.period === 'evening' && !approved) return setError("Approve tomorrow's plan first (it may be empty).")
    try {
      setError('')
      await onSave(finish(r, conclusion, new Date(), r.period === 'evening' ? plan.map((p) => p.id) : undefined))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <div className="agenda stack">
      {r.period === 'evening' ? (
        <>
          <Step n={1} title="Today">
            {AREAS.map((a) => {
              const mine = inPeriod.filter((e) => e.area === a)
              return <p key={a}><strong>{AREA_LABEL[a]}:</strong> {mine.length ? mine.map((e) => e.text).join(' · ') : <span className="muted">nothing</span>}</p>
            })}
          </Step>
          <Step n={2} title="Spending">
            <p>Spent today {formatRupees(spent)}{money.left !== null && <> · {formatRupees(money.left)} left this month</>}</p>
            {spends.filter((e) => e.overReason).map((e) => <p key={e.id} className="error">Over a limit: {e.text} — “{e.overReason}”</p>)}
            {spends.filter((e) => e.necessary === false).length > 0 && <p className="muted">Not necessary today: {spends.filter((e) => e.necessary === false).map((e) => e.text).join(', ')}</p>}
          </Step>
          <Step n={3} title="Decisions">
            <p>{binding.length} binding · {cooling.length} cooling</p>
            {binding.some((d) => d.review) && <p>Marked for review: {binding.filter((d) => d.review).map((d) => d.title).join(', ')}</p>}
            {binding.length > 0 && (
              <p>
                While this review is open, a binding decision can be overturned after discussion.{' '}
                <button type="button" className="link" onClick={() => onGo('decisions')}>Open decisions</button>
              </p>
            )}
          </Step>
          <Step n={4} title="Tomorrow's plan">
            {plan.length ? (
              <ul className="plain">{plan.map((p) => <li key={p.id}><time>{p.time}</time> {p.text}</li>)}</ul>
            ) : (
              <p className="muted">Nothing planned for tomorrow yet.</p>
            )}
            <PlanForm day={tomorrow} onAdd={onAdd} />
            <label className="check">
              <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
              <span>I approve tomorrow's plan</span>
            </label>
          </Step>
        </>
      ) : (
        <>
          <Step n={1} title="Money">
            <p>Spent {formatRupees(spent)} in this period{r.period === 'monthly' && money.left !== null && <> · {formatRupees(money.left)} left</>}</p>
            {r.period === 'monthly' && <CategoryLines entries={data.entries} limits={data.limits} month={month} />}
          </Step>
          <Step n={2} title="Behind">
            {behind.length || due.length || health.length ? (
              <>
                {behind.map((p) => <p key={p.id}><strong>{p.name}:</strong> {explainBehind(p, now)}</p>)}
                {due.length > 0 && <p><strong>Get in touch:</strong> {due.map((p) => p.name).join(', ')}</p>}
                {health.map((h) => <p key={h}>{h}</p>)}
              </>
            ) : (
              <p className="muted">Nothing behind.</p>
            )}
          </Step>
          <Step n={3} title="Decisions">
            <p>{madeHere.length} recorded in this period · {binding.length} binding now</p>
          </Step>
          {r.period === 'monthly' && (
            <Step n={4} title="Bylaws">
              <p>
                Bylaws can be changed while this review is open.{' '}
                <button type="button" className="link" onClick={() => onGo('bylaws')}>Open bylaws</button>
              </p>
            </Step>
          )}
        </>
      )}
      <form className="stack" onSubmit={done} noValidate aria-label={`Finish the ${PERIOD_LABEL[r.period].toLowerCase()}`}>
        <label>
          Conclusion
          <textarea rows={2} maxLength={MAX_TEXT} value={conclusion} onChange={(e) => setConclusion(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary">Finish review</button>
      </form>
    </div>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="step">
      <h3><span className="step-n">{n}</span> {title}</h3>
      {children}
    </section>
  )
}

function CategoryLines({ entries, limits, month }: { entries: Entry[]; limits: Limit[]; month: string }) {
  const spent = byCategory(entries, month)
  const limit = currentLimits(limits)
  const cats = Object.keys({ ...spent, ...limit }) as (keyof typeof CATEGORY_LABEL)[]
  if (!cats.length) return null
  return (
    <ul className="plain">
      {cats.map((c) => {
        const s = spent[c] ?? 0
        const l = limit[c]
        return (
          <li key={c} className={l !== undefined && s > l ? 'over' : ''}>
            {CATEGORY_LABEL[c]}: {formatRupees(s)}{l !== undefined && <> of {formatRupees(l)}</>}
          </li>
        )
      })}
    </ul>
  )
}

function PlanForm({ day, onAdd }: { day: string; onAdd: Props['onAdd'] }) {
  const [text, setText] = useState('')
  const [time, setTime] = useState('')
  const [area, setArea] = useState<Area>('personal')
  const [error, setError] = useState('')
  return (
    <div className="inline-form" role="group" aria-label="New item for tomorrow">
      <label>
        Add to tomorrow
        <input value={text} maxLength={MAX_TEXT} onChange={(e) => setText(e.target.value)} />
      </label>
      <label>
        At
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label>
        For
        <select value={area} onChange={(e) => setArea(e.target.value as Area)}>
          {AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
        </select>
      </label>
      <button
        type="button"
        className="ghost"
        onClick={async () => {
          if (!text.trim() || !time) return setError('Write what and when.')
          setError('')
          await onAdd({ area, kind: 'schedule', text: text.trim(), time, day })
          setText('')
          setTime('')
        }}
      >
        Add
      </button>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  )
}
