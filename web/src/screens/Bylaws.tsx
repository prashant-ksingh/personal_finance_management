import { useState, type FormEvent } from 'react'
import { amendBylaw, canEditBylaws, FOUNDING_HOURS, inForce, latest, MAX_TITLE, newBylaw, repealBylaw, type BoardRecord, type Bylaw } from '../decisions'

interface Props {
  bylaws: Bylaw[]
  /** A monthly review is open now: bylaws can be changed. */
  inMonthlyReview?: boolean
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

export function Bylaws({ bylaws, inMonthlyReview = false, now, onSave }: Props) {
  const current = inForce(bylaws)
  const all = latest(bylaws)
  const repealed = all.filter((b) => b.status === 'repealed').sort((a, b) => a.number - b.number)
  const edit = canEditBylaws(all, { inMonthlyReview, now })
  const founding = edit.ok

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
      {founding && <FoundingForm next={Math.max(0, ...all.map((b) => b.number)) + 1} first={all.length === 0} monthly={inMonthlyReview} onSave={onSave} />}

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

function FoundingForm({ next, first, monthly, onSave }: { next: number; first: boolean; monthly: boolean; onSave: Props['onSave'] }) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !text.trim()) return setError('Give the bylaw a title and its text.')
    setError('')
    try {
      await onSave(newBylaw(next, title, text, new Date(), crypto.randomUUID()))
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
