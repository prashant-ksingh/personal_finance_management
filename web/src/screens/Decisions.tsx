import { RecordPapers, type PaperTools } from './Papers'
import { useState, type FormEvent } from 'react'
import {
  allowed,
  bindingAt,
  change,
  complete,
  COOLING_HOURS,
  DECISION_SECTIONS,
  latest,
  markReview,
  MAX_TITLE,
  newDecision,
  newPoint,
  overturn,
  place,
  sectionOf,
  statusOf,
  withdraw,
  type BoardRecord,
  type CoolingHours,
  type Decision,
  type DecisionSection,
  type Place,
  type Point,
  type Status,
} from '../decisions'
import { AREA_LABEL, AREAS, localDay, MAX_TEXT, type Area } from '../records'

interface Props {
  decisions: Decision[]
  points: Point[]
  /** People a decision may be about. */
  people?: { id: string; name: string }[]
  /** An evening review is open now: binding decisions can be overturned. */
  inEveningReview?: boolean
  /** Set when search opens a decision: every section shows again, so it cannot be hidden. */
  find?: object | null
  /** Start a new decision about this person. */
  /** Quick add asked for a new decision: the form opens. */
  start?: object | null
  about?: string
  papers?: PaperTools
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

const SECTION: Record<DecisionSection, { tab: string; title: string; none: string }> = {
  review: { tab: 'For review', title: 'Marked for review', none: 'Nothing is marked for review.' },
  pending: { tab: 'Pending', title: 'Pending: can still be changed or withdrawn', none: 'Nothing cooling.' },
  locked: { tab: 'Locked', title: 'Locked', none: 'No locked decisions.' },
  placed: { tab: 'In place', title: 'In the bylaws or implemented', none: 'Nothing put in place yet.' },
  closed: { tab: 'Closed', title: 'Closed', none: 'No closed decisions.' },
}
/** The order of the tabs: the way a decision moves. */
const TABS = ['pending', 'locked', 'placed', 'review', 'closed'] as const

const STATUS_LABEL: Record<Status, string> = {
  cooling: 'Cooling',
  binding: 'Binding',
  withdrawn: 'Withdrawn',
  overturned: 'Overturned',
  completed: 'Completed',
  expired: 'Expired',
}

const dayLabel = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const when = (d: Date) => d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

export function Decisions({ decisions, points, people = [], inEveningReview = false, find = null, about = '', papers, now, onSave, start = null }: Props) {
  const [tab, setTab] = useState<DecisionSection | 'all'>('all')
  const [msg, setMsg] = useState('')
  const [adding, setAdding] = useState(!!about)
  const [started, setStarted] = useState<object | null>(null)
  if (start && start !== started) {
    setStarted(start)
    setAdding(true)
  }
  const [seen, setSeen] = useState(find)
  if (find !== seen) {
    setSeen(find)
    setTab('all')
  }
  const current = latest(decisions).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const group = (s: DecisionSection) => current.filter((d) => sectionOf(d, now) === s)
  const closed = group('closed')
  const pointsFor = (id: string) => points.filter((p) => p.decisionId === id).sort((a, b) => a.created.localeCompare(b.created))

  const card = (d: Decision) => <DecisionCard key={d.id} d={d} papers={papers} points={pointsFor(d.id)} now={now} inEveningReview={inEveningReview} onSave={onSave} onDone={setMsg} />

  return (
    <main className="home">
      {adding
        ? <NewDecision about={about} now={now} people={people} onSave={onSave} onDone={(m) => { setAdding(false); setMsg(m) }} />
        : <div><button className="primary" onClick={() => setAdding(true)}>Record a decision</button></div>}
      <div className="pfil" role="group" aria-label="Show decisions">
        <button className={`chip ${tab === 'all' ? 'primary' : ''}`} aria-pressed={tab === 'all'} onClick={() => setTab('all')}>All {current.length}</button>
        {TABS.map((s) => (
          <button key={s} className={`chip ${tab === s ? 'primary' : ''}`} aria-pressed={tab === s} onClick={() => setTab(s)}>
            {SECTION[s].tab} {group(s).length}
          </button>
        ))}
      </div>
      <p className="sr-live" role="status" aria-live="polite">{msg}</p>
      {DECISION_SECTIONS.map((s) => {
        const list = group(s)
        // All: the closed ones stay folded below; the review and in-place parts show once they hold something.
        if (tab === 'all' ? s === 'closed' || (!list.length && (s === 'review' || s === 'placed')) : tab !== s) return null
        return (
          <section key={s} aria-labelledby={`${s}-title`} className="stack">
            <h2 id={`${s}-title`}>{SECTION[s].title}</h2>
            {list.length ? list.map(card) : <p className="muted">{SECTION[s].none}</p>}
          </section>
        )
      })}
      {tab === 'all' && closed.length > 0 && (
        <details className="card closed">
          <summary>Closed decisions ({closed.length})</summary>
          <div className="stack">{closed.map(card)}</div>
        </details>
      )}
    </main>
  )
}

function NewDecision({ about, now, people, onSave, onDone }: { about: string; now: Date; people: { id: string; name: string }[]; onSave: Props['onSave']; onDone: (msg: string) => void }) {
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [area, setArea] = useState<Area>('personal')
  const [cooling, setCooling] = useState<CoolingHours>(24)
  const [endDate, setEndDate] = useState('')
  const [personId, setPersonId] = useState(about)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Write what was decided.')
    setError('')
    try {
      await onSave(newDecision({ area, title, reason, coolingHours: cooling, endDate: endDate || undefined, personId: personId || undefined }, new Date(), crypto.randomUUID()))
      onDone('Recorded. It is under Pending.')
    } catch {
      setError('It was not saved. Try again.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="new-decision-title" noValidate>
      <h2 id="new-decision-title">Record a decision</h2>
      <label>
        What was decided
        <input value={title} maxLength={MAX_TITLE} autoFocus onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        Why
        <textarea rows={2} value={reason} maxLength={MAX_TEXT} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="field-row">
        <label>
          Area
          <select value={area} onChange={(e) => setArea(e.target.value as Area)}>
            {AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
          </select>
        </label>
        <label>
          Cooling time
          <select value={cooling} onChange={(e) => setCooling(Number(e.target.value) as CoolingHours)}>
            {COOLING_HOURS.map((h) => <option key={h} value={h}>{h} hours</option>)}
          </select>
        </label>
        <label>
          Ends on (optional)
          <input type="date" value={endDate} min={now.toISOString().slice(0, 10)} onChange={(e) => setEndDate(e.target.value)} />
        </label>
        {people.length > 0 && (
          <label>
            About a person (optional)
            <select value={personId} onChange={(e) => setPersonId(e.target.value)}>
              <option value="">Nobody</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <p className="muted">It becomes binding after the cooling time. Until then you can change or withdraw it.</p>
      <div className="dialog-actions">
        <button type="button" className="ghost" onClick={() => onDone('')}>Cancel</button>
        <button className="primary">Record decision</button>
      </div>
    </form>
  )
}

function DecisionCard({ d, points, papers, now, inEveningReview, onSave, onDone }: { d: Decision; papers?: PaperTools; points: Point[]; now: Date; inEveningReview: boolean; onSave: Props['onSave']; onDone: (msg: string) => void }) {
  const [placing, setPlacing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmWithdraw, setConfirmWithdraw] = useState(false)
  const [title, setTitle] = useState(d.title)
  const [reason, setReason] = useState(d.reason)
  const [point, setPoint] = useState('')
  const [conclusion, setConclusion] = useState('')
  const [error, setError] = useState('')
  const status = statusOf(d, now)
  const ctx = { now, inEveningReview }
  const can = (a: Parameters<typeof allowed>[1]) => allowed(d, a, ctx).ok

  async function save(make: () => BoardRecord, done = '') {
    setError('')
    try {
      await onSave(make())
      onDone(done)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It was not saved.')
      return false
    }
  }

  return (
    <article id={`rec-${d.id}`} className={`card decision ${status}`} aria-label={d.title}>
      <div className="decision-head">
        <span className={`status ${status}`}>{STATUS_LABEL[status]}</span>
        <span className="tag">{AREA_LABEL[d.area]}</span>
      </div>
      {editing ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await save(() => change(d, { title, reason }, new Date()))) setEditing(false)
          }}
        >
          <label>
            What was decided
            <input value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Why
            <textarea rows={2} value={reason} maxLength={MAX_TEXT} onChange={(e) => setReason(e.target.value)} />
          </label>
          <p className="muted">Saving a change starts the cooling time again.</p>
          <div className="dialog-actions">
            <button type="button" className="ghost" onClick={() => setEditing(false)}>Cancel</button>
            <button className="primary">Save change</button>
          </div>
        </form>
      ) : (
        <>
          <h3>{d.title}</h3>
          {d.reason && <p className="muted">{d.reason}</p>}
        </>
      )}

      <p className="when">
        {status === 'cooling' && <>Binding from {when(bindingAt(d))}</>}
        {status === 'binding' && <>Binding since {when(bindingAt(d))}{d.endDate && <>, until {d.endDate}</>}</>}
        {status === 'binding' && d.placed && <><br />{placeWords(d)}</>}
        {status === 'overturned' && <>Overturned in the evening review: {d.note}</>}
        {status === 'expired' && <>Ended {d.endDate}</>}
      </p>

      {!editing && (
        <div className="decision-actions">
          {can('change') && <button className="ghost" onClick={() => setEditing(true)}>Change</button>}
          {can('withdraw') &&
            (confirmWithdraw ? (
              <button className="ghost warn" onClick={() => save(() => withdraw(d, new Date()), 'Withdrawn. It is under Closed.')}>Confirm withdraw</button>
            ) : (
              <button className="ghost" onClick={() => setConfirmWithdraw(true)}>Withdraw</button>
            ))}
          {can('complete') && <button className="ghost" onClick={() => save(() => complete(d, new Date()), 'Completed. It is under Closed.')}>Mark completed</button>}
          {can('place') && !placing && <button className="ghost" onClick={() => setPlacing(true)}>{d.placed ? 'Change how or when' : 'Put in place'}</button>}
          {can('review') && (
            <button className="ghost" onClick={() => save(() => markReview(d, !d.review, new Date()), d.review ? 'No longer marked for review.' : 'Marked. It is under For review.')}>
              {d.review ? 'Review done' : 'Mark for review'}
            </button>
          )}
        </div>
      )}
      {placing && can('place') && (
        <PlaceForm
          d={d}
          now={now}
          onCancel={() => setPlacing(false)}
          onPlace={async (how, day) => {
            if (await save(() => place(d, how, day, new Date()), how === 'bylaw' ? 'Sent to the bylaws. It is under In place.' : 'Implemented. It is under In place.')) setPlacing(false)
          }}
        />
      )}
      {status === 'binding' && !can('overturn') && <p className="muted">Only the evening review can overturn it, after a discussion.</p>}
      {can('overturn') && (
        <form
          className="stack overturn"
          aria-label={`Overturn ${d.title}`}
          noValidate
          onSubmit={async (e) => {
            e.preventDefault()
            if (!conclusion.trim()) return setError('Write the conclusion of the discussion first.')
            if (await save(() => overturn(d, conclusion, { now: new Date(), inEveningReview }))) setConclusion('')
          }}
        >
          <label>
            Evening review: conclusion of the discussion
            <textarea rows={2} maxLength={MAX_TEXT} value={conclusion} onChange={(e) => setConclusion(e.target.value)} />
          </label>
          <button className="ghost warn">Overturn</button>
        </form>
      )}

      {(points.length > 0 || can('point')) && (
        <div className="points">
          {points.length > 0 && (
            <ul>
              {points.map((p) => (
                <li key={p.id}>
                  <time>{when(new Date(p.created))}</time> {p.text}
                </li>
              ))}
            </ul>
          )}
          {can('point') && (
            <form
              className="inline-form"
              onSubmit={async (e) => {
                e.preventDefault()
                if (!point.trim()) return
                if (await save(() => newPoint(d.id, point, new Date(), crypto.randomUUID()))) setPoint('')
              }}
            >
              <label>
                Add a point for the evening discussion
                <input value={point} maxLength={MAX_TEXT} onChange={(e) => setPoint(e.target.value)} />
              </label>
              <button className="ghost">Add point</button>
            </form>
          )}
        </div>
      )}
      {papers && <details className="papers"><summary>Papers: {papers.files.filter((f) => f.recordId === d.id).length}</summary><RecordPapers id={d.id} tools={papers} /></details>}
      {error && <p role="alert" className="error">{error}</p>}
    </article>
  )
}

function placeWords(d: Decision): string {
  const day = dayLabel(d.effective!)
  if (d.placed === 'implemented') return `Implemented, in effect from ${day}`
  return d.bylawId ? `In the bylaws, in effect from ${day}` : `Sent to the bylaws, in effect from ${day}. The monthly review writes it.`
}

/** Carried out, or sent to the bylaws, and from which day. */
function PlaceForm({ d, now, onPlace, onCancel }: { d: Decision; now: Date; onPlace: (how: Place, day: string) => Promise<void>; onCancel: () => void }) {
  const [how, setHow] = useState<Place>(d.placed ?? 'implemented')
  const [day, setDay] = useState(d.effective ?? localDay(now))
  return (
    <form className="stack" aria-label={`Put in place: ${d.title}`} noValidate onSubmit={(e) => { e.preventDefault(); void onPlace(how, day) }}>
      <div className="field-row">
        <label>
          How
          <select value={how} onChange={(e) => setHow(e.target.value as Place)}>
            <option value="implemented">Implemented</option>
            <option value="bylaw">Send to the bylaws</option>
          </select>
        </label>
        <label>
          In effect from
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>
      {how === 'bylaw' && <p className="muted">It waits on the Bylaws page until the monthly review writes it.</p>}
      <div className="dialog-actions">
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button className="primary">Save</button>
      </div>
    </form>
  )
}
