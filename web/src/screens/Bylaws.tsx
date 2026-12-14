import { useState, type FormEvent } from 'react'
import { canEditBylaws, FOUNDING_HOURS, inForce, latest, MAX_TITLE, newBylaw, type BoardRecord, type Bylaw } from '../decisions'

interface Props {
  bylaws: Bylaw[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

export function Bylaws({ bylaws, now, onSave }: Props) {
  const current = inForce(bylaws)
  const all = latest(bylaws)
  const repealed = all.filter((b) => b.status === 'repealed').sort((a, b) => a.number - b.number)
  const edit = canEditBylaws(all, { inMonthlyReview: false, now })
  const founding = edit.ok

  return (
    <main className="home">
      <section className="card stack" aria-labelledby="bylaws-title">
        <h2 id="bylaws-title">Bylaws in force</h2>
        {current.length ? (
          <ol className="bylaws">
            {current.map((b) => (
              <li key={b.id} value={b.number}>
                <h3>{b.title}</h3>
                <p>{b.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">No bylaws yet.</p>
        )}
        {!founding && <p className="muted">{edit.why}</p>}
      </section>

      {founding && <FoundingForm next={Math.max(0, ...all.map((b) => b.number)) + 1} first={all.length === 0} onSave={onSave} />}

      {repealed.length > 0 && (
        <details className="card closed">
          <summary>Repealed ({repealed.length})</summary>
          <ol className="bylaws">
            {repealed.map((b) => (
              <li key={b.id} value={b.number}>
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

function FoundingForm({ next, first, onSave }: { next: number; first: boolean; onSave: Props['onSave'] }) {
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
      <h2 id="founding-title">Founding bylaws</h2>
      <p className="muted">
        {first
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
