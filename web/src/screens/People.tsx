import { useState, type FormEvent } from 'react'
import { latest, type BoardRecord, type Decision } from '../decisions'
import { conflicts, daysSinceContact, dueForContact, HOW, HOW_LABEL, lastContact, newContact, newPerson, updatePerson, type Contact, type How, type Person } from '../people'
import { localDay, MAX_TEXT } from '../records'

interface Props {
  people: Person[]
  contacts: Contact[]
  decisions: Decision[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

const niceDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

export function People({ people, contacts, decisions, now, onSave }: Props) {
  const all = latest(people).filter((p) => p.status === 'active').sort((a, b) => a.name.localeCompare(b.name))
  const due = all.filter((p) => dueForContact(p, contacts, now))

  return (
    <main className="home">
      {due.length > 0 && (
        <p className="card pushback" role="status">
          <strong>Time to get in touch:</strong> {due.map((p) => p.name).join(', ')}
        </p>
      )}
      <section className="stack" aria-labelledby="people-title">
        <h2 id="people-title">People</h2>
        {all.length ? (
          all.map((p) => <PersonCard key={p.id} p={p} contacts={contacts} decisions={decisions} now={now} onSave={onSave} />)
        ) : (
          <p className="muted">Nobody yet. Add the people who matter, or who need watching.</p>
        )}
      </section>
      <NewPerson onSave={onSave} />
    </main>
  )
}

function NewPerson({ onSave }: { onSave: Props['onSave'] }) {
  const [name, setName] = useState('')
  const [relation, setRelation] = useState('')
  const [gap, setGap] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const p = newPerson({ name, relation, notes: '', keepInTouchDays: gap ? Number(gap) : undefined }, new Date(), crypto.randomUUID())
      setError('')
      await onSave(p)
      setName('')
      setRelation('')
      setGap('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="new-person-title" noValidate>
      <h2 id="new-person-title">Add a person</h2>
      <div className="field-row">
        <label>
          Name
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Who they are
          <input value={relation} maxLength={60} placeholder="Cousin, client, mentor…" onChange={(e) => setRelation(e.target.value)} />
        </label>
        <label>
          Keep in touch every (days)
          <input inputMode="numeric" value={gap} placeholder="Optional" onChange={(e) => setGap(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary">Add person</button>
    </form>
  )
}

function PersonCard({ p, contacts, decisions, now, onSave }: { p: Person } & Omit<Props, 'people'>) {
  const mine = contacts.filter((c) => c.personId === p.id).sort((a, b) => b.day.localeCompare(a.day) || b.created.localeCompare(a.created))
  const about = latest(decisions).filter((d) => d.personId === p.id)
  const last = lastContact(p, contacts)
  const since = daysSinceContact(p, contacts, now)
  const due = dueForContact(p, contacts, now)
  const [how, setHow] = useState<How>('call')
  const [day, setDay] = useState(localDay(now))
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState(p.notes)
  const [error, setError] = useState('')
  const against = conflicts(p.id, how, decisions, now)

  async function log(e: FormEvent) {
    e.preventDefault()
    // The board holds him to what he decided about this person.
    if (against.length && !reason.trim()) return setError('This goes against a binding decision. Say why before saving.')
    try {
      const c = newContact({ personId: p.id, day, how, note, againstDecision: against[0]?.id, reason: against.length ? reason : undefined }, new Date(), crypto.randomUUID())
      setError('')
      await onSave(c)
      setNote('')
      setReason('')
      setHow('call')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <article className={due ? 'card project behind' : 'card project'} aria-label={p.name}>
      <div className="decision-head">
        {p.relation && <span className="tag">{p.relation}</span>}
        {due && <span className="status behind">Get in touch</span>}
      </div>
      <h3>{p.name}</h3>
      <p className="muted">
        {last ? <>Last contact {niceDay(last)} ({since === 0 ? 'today' : `${since} day${since === 1 ? '' : 's'} ago`})</> : 'No contact logged yet'}
        {p.keepInTouchDays && <> · every {p.keepInTouchDays} days</>}
      </p>
      {about.length > 0 && (
        <ul className="plain">
          {about.map((d) => <li key={d.id}><span className="kind">Decision</span> {d.title}</li>)}
        </ul>
      )}

      <form className="stack" onSubmit={log} noValidate aria-label={`Log contact with ${p.name}`}>
        <div className="field-row">
          <label>
            What happened
            <select value={how} onChange={(e) => setHow(e.target.value as How)}>
              {HOW.map((h) => <option key={h} value={h}>{HOW_LABEL[h]}</option>)}
            </select>
          </label>
          <label>
            Day
            <input type="date" value={day} max={localDay(now)} onChange={(e) => setDay(e.target.value)} />
          </label>
        </div>
        <label>
          Note
          <input value={note} maxLength={MAX_TEXT} onChange={(e) => setNote(e.target.value)} />
        </label>
        {against.length > 0 && (
          <div className="pushback" role="alert">
            <p><strong>The board objects.</strong> You decided: “{against[0].title}”.</p>
            <label>
              Why are you going against it?
              <textarea rows={2} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary">Log contact</button>
      </form>

      {mine.length > 0 && (
        <details>
          <summary>History ({mine.length})</summary>
          <ul className="spends">
            {mine.map((c) => (
              <li key={c.id}>
                <time>{niceDay(c.day)}</time>
                <span className="tag">{HOW_LABEL[c.how]}</span>
                <span className="text">{c.note}</span>
                {c.reason && <span className="reason">Against a decision — reason: {c.reason}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      <details>
        <summary>Notes</summary>
        <div className="stack">
          <textarea rows={3} aria-label={`Notes about ${p.name}`} maxLength={MAX_TEXT} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className="ghost" disabled={notes === p.notes} onClick={() => onSave(updatePerson(p, { notes }, new Date()))}>Save notes</button>
        </div>
      </details>
    </article>
  )
}
