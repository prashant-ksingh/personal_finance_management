import { useState, type FormEvent } from 'react'
import { amendBylaw, becameBylaw, canEditBylaws, FOUNDING_HOURS, inForce, latest, MAX_TITLE, newBylaw, repealBylaw, waitingForBylaws, type BoardRecord, type Bylaw, type Decision } from '../decisions'

interface Props {
  bylaws: Bylaw[]
  /** Those sent to the bylaws wait here until they are written. */
  decisions?: Decision[]
  /** A monthly review is open now: bylaws can be changed. */
  inMonthlyReview?: boolean
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

export function Bylaws({ bylaws, decisions = [], inMonthlyReview = false, now, onSave }: Props) {
  const current = inForce(bylaws)
  const all = latest(bylaws)
  const repealed = all.filter((b) => b.status === 'repealed').sort((a, b) => a.number - b.number)
  const edit = canEditBylaws(all, { inMonthlyReview, now })
  const founding = edit.ok
  const waiting = waitingForBylaws(decisions, now)
  const [fromId, setFromId] = useState('')
  const from = waiting.find((d) => d.id === fromId)

  return (
    <main className="home">
      <section className="card stack" aria-labelledby="bylaws-title">
        <h2 id="bylaws-title">Bylaws in force</h2>
        {current.length ? (
          <ol className="bylaws">
            {current.map((b) => (
              <li key={b.id} id={`rec-${b.id}`} value={b.number}>
                {inMonthlyReview ? <ReviewBylaw b={b} onSave={onSave} /> : (
                  <>
                    <h3>{b.title}</h3>
                    <p>{b.text}</p>
                  </>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">No bylaws yet.</p>
        )}
        {!founding && <p className="muted">{edit.why}</p>}
      </section>

      {inMonthlyReview && <p className="card notice" role="status">The monthly review is open: bylaws can be added, amended or repealed until it ends.</p>}
      {waiting.length > 0 && (
        <section className="card stack" aria-labelledby="waiting-title">
          <h2 id="waiting-title">Sent from Decisions</h2>
          <ul className="waiting">
            {waiting.map((d) => (
              <li key={d.id}>
                <span><strong>{d.title}</strong><br /><span className="muted">In effect from {dayLabel(d.effective!)}</span></span>
                {founding && <button className="ghost" aria-label={`Write ${d.title} as a bylaw`} aria-pressed={from?.id === d.id} onClick={() => setFromId(d.id)}>Write as a bylaw</button>}
              </li>
            ))}
          </ul>
          <p className="muted">{founding ? 'Pick one to fill in the form below, then adopt it.' : 'They are written in the monthly review.'}</p>
        </section>
      )}
      {founding && <FoundingForm key={from?.id ?? ''} from={from} next={Math.max(0, ...all.map((b) => b.number)) + 1} first={all.length === 0} monthly={inMonthlyReview} onSave={onSave} />}

      {repealed.length > 0 && (
        <details className="card closed">
          <summary>Repealed ({repealed.length})</summary>
          <ol className="bylaws">
            {repealed.map((b) => (
              <li key={b.id} id={`rec-${b.id}`} value={b.number}>
                <h3>{b.title}</h3>
                <p className="muted">{b.text}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </main>
  )
}

const dayLabel = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

function FoundingForm({ from, next, first, monthly, onSave }: { from?: Decision; next: number; first: boolean; monthly: boolean; onSave: Props['onSave'] }) {
  const [title, setTitle] = useState(from?.title ?? '')
  const [text, setText] = useState(from ? `${from.reason || from.title}\nIn effect from ${dayLabel(from.effective!)}.` : '')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !text.trim()) return setError('Give the bylaw a title and its text.')
    setError('')
    try {
      const b = newBylaw(next, title, text, new Date(), crypto.randomUUID())
      const placed = from && becameBylaw(from, b.id, new Date()) // refused before anything is saved
      await onSave(b)
      if (placed) await onSave(placed)
      setTitle('')
      setText('')
    } catch {
      setError('It was not saved. Try again.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="founding-title" noValidate>
      <h2 id="founding-title">{monthly ? 'New bylaw' : 'Founding bylaws'}</h2>
      <p className="muted">
        {monthly
          ? 'Adopted in this monthly review.'
          : first
          ? `Write the board's first bylaws. You have ${FOUNDING_HOURS} hours from the first one; after that, bylaws change only in the monthly review.`
          : `The founding window is open until ${FOUNDING_HOURS} hours after the first bylaw. After that, bylaws change only in the monthly review.`}
      </p>
      <label>
        Bylaw {next} — title
        <input value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        Text
        <textarea rows={3} value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary">Adopt bylaw {next}</button>
    </form>
  )
}

function ReviewBylaw({ b, onSave }: { b: Bylaw; onSave: Props['onSave'] }) {
  const [editing, setEditing] = useState(false)
  const [sure, setSure] = useState(false)
  const [title, setTitle] = useState(b.title)
  const [text, setText] = useState(b.text)
  const [error, setError] = useState('')

  async function run(make: () => Bylaw) {
    setError('')
    try {
      await onSave(make())
      setEditing(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It was not saved.')
    }
  }

  if (editing)
    return (
      <form className="stack" noValidate aria-label={`Amend bylaw ${b.number}`} onSubmit={(e) => { e.preventDefault(); run(() => amendBylaw(b, title, text, new Date())) }}>
        <label>
          Title
          <input value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Text
          <textarea rows={3} value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="decision-actions">
          <button className="primary">Save amendment</button>
          <button type="button" className="ghost" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </form>
    )
  return (
    <>
      <h3>{b.title}</h3>
      <p>{b.text}</p>
      <div className="decision-actions">
        <button className="ghost" onClick={() => setEditing(true)}>Amend</button>
        {sure ? (
          <button className="ghost warn" onClick={() => run(() => repealBylaw(b, new Date()))}>Confirm repeal</button>
        ) : (
          <button className="ghost" onClick={() => setSure(true)}>Repeal</button>
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </>
  )
}
