import { useState, type FormEvent } from 'react'
import {
  allowed,
  bindingAt,
  change,
  complete,
  COOLING_HOURS,
  latest,
  MAX_TITLE,
  newDecision,
  newPoint,
  overturn,
  statusOf,
  withdraw,
  type BoardRecord,
  type CoolingHours,
  type Decision,
  type Point,
  type Status,
} from '../decisions'
import { AREA_LABEL, AREAS, MAX_TEXT, type Area } from '../records'

interface Props {
  decisions: Decision[]
  points: Point[]
  /** People a decision may be about. */
  people?: { id: string; name: string }[]
  /** An evening review is open now: binding decisions can be overturned. */
  inEveningReview?: boolean
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

const STATUS_LABEL: Record<Status, string> = {
  cooling: 'Cooling',
  binding: 'Binding',
  withdrawn: 'Withdrawn',
  overturned: 'Overturned',
  completed: 'Completed',
  expired: 'Expired',
}

const when = (d: Date) => d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

export function Decisions({ decisions, points, people = [], inEveningReview = false, now, onSave }: Props) {
  const current = latest(decisions).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const group = (s: Status[]) => current.filter((d) => s.includes(statusOf(d, now)))
  const cooling = group(['cooling'])
  const binding = group(['binding'])
  const closed = group(['withdrawn', 'overturned', 'completed', 'expired'])
  const pointsFor = (id: string) => points.filter((p) => p.decisionId === id).sort((a, b) => a.created.localeCompare(b.created))

  const card = (d: Decision) => <DecisionCard key={d.id} d={d} points={pointsFor(d.id)} now={now} inEveningReview={inEveningReview} onSave={onSave} />

  return (
    <main className="home">
      <NewDecision now={now} people={people} onSave={onSave} />
      <section aria-labelledby="binding-title" className="stack">
        <h2 id="binding-title">Binding</h2>
        {binding.length ? binding.map(card) : <p className="muted">No binding decisions.</p>}
      </section>
      <section aria-labelledby="cooling-title" className="stack">
        <h2 id="cooling-title">Cooling — can still be changed or withdrawn</h2>
        {cooling.length ? cooling.map(card) : <p className="muted">Nothing cooling.</p>}
      </section>
      {closed.length > 0 && (
        <details className="card closed">
          <summary>Closed decisions ({closed.length})</summary>
          <div className="stack">{closed.map(card)}</div>
        </details>
      )}
    </main>
  )
}

function NewDecision({ now, people, onSave }: { now: Date; people: { id: string; name: string }[]; onSave: Props['onSave'] }) {
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [area, setArea] = useState<Area>('personal')
  const [cooling, setCooling] = useState<CoolingHours>(24)
  const [endDate, setEndDate] = useState('')
  const [personId, setPersonId] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Write what was decided.')
    setError('')
    try {
      await onSave(newDecision({ area, title, reason, coolingHours: cooling, endDate: endDate || undefined, personId: personId || undefined }, new Date(), crypto.randomUUID()))
      setTitle('')
      setReason('')
      setEndDate('')
      setPersonId('')
    } catch {
      setError('It was not saved. Try again.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="new-decision-title" noValidate>
      <h2 id="new-decision-title">Record a decision</h2>
      <label>
        What was decided
        <input value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} />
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
      <button className="primary">Record decision</button>
    </form>
  )
}

function DecisionCard({ d, points, now, inEveningReview, onSave }: { d: Decision; points: Point[]; now: Date; inEveningReview: boolean; onSave: Props['onSave'] }) {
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

  async function save(make: () => BoardRecord) {
    setError('')
    try {
      await onSave(make())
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
        {status === 'overturned' && <>Overturned in the evening review: {d.note}</>}
        {status === 'expired' && <>Ended {d.endDate}</>}
      </p>

      {!editing && (
        <div className="decision-actions">
          {can('change') && <button className="ghost" onClick={() => setEditing(true)}>Change</button>}
          {can('withdraw') &&
            (confirmWithdraw ? (
              <button className="ghost warn" onClick={() => save(() => withdraw(d, new Date()))}>Confirm withdraw</button>
            ) : (
              <button className="ghost" onClick={() => setConfirmWithdraw(true)}>Withdraw</button>
            ))}
          {can('complete') && <button className="ghost" onClick={() => save(() => complete(d, new Date()))}>Mark completed</button>}
        </div>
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
      {error && <p role="alert" className="error">{error}</p>}
    </article>
  )
}
