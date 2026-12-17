import { useState, type FormEvent } from 'react'
import { latest, type BoardRecord } from '../decisions'
import type { InboxItem } from '../inbox'
import { expectedProgress, explainBehind, isBehind, needsReason, newProject, setProgress, setStatus, type Project } from '../projects'
import { AREA_LABEL, AREAS, localDay, MAX_TEXT, type Area } from '../records'
import { Filed } from './Inbox'

interface Props {
  projects: Project[]
  /** Links filed under a project from the Inbox. */
  inbox: InboxItem[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

const niceDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export function Projects({ projects, inbox, now, onSave }: Props) {
  const all = latest(projects).sort((a, b) => a.due.localeCompare(b.due))
  const active = all.filter((p) => p.status === 'active')
  const behind = active.filter((p) => isBehind(p, now))
  const rest = all.filter((p) => p.status !== 'active')

  return (
    <main className="home">
      {behind.length > 0 && (
        <p className="card pushback" role="status">
          <strong>Behind: {behind.length}.</strong> {behind.map((p) => p.name).join(', ')}
        </p>
      )}
      <section className="stack" aria-labelledby="active-title">
        <h2 id="active-title">Active projects</h2>
        {active.length ? active.map((p) => <ProjectCard key={p.id} p={p} inbox={inbox} now={now} onSave={onSave} />) : <p className="muted">No active projects.</p>}
      </section>
      <NewProject now={now} onSave={onSave} />
      {rest.length > 0 && (
        <details className="card closed">
          <summary>Paused and done ({rest.length})</summary>
          <div className="stack">{rest.map((p) => <ProjectCard key={p.id} p={p} inbox={inbox} now={now} onSave={onSave} />)}</div>
        </details>
      )}
    </main>
  )
}

function NewProject({ now, onSave }: { now: Date; onSave: Props['onSave'] }) {
  const today = localDay(now)
  const [name, setName] = useState('')
  const [area, setArea] = useState<Area>('professional')
  const [start, setStart] = useState(today)
  const [due, setDue] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const p = newProject({ name, area, start, due }, new Date(), crypto.randomUUID())
      setError('')
      await onSave(p)
      setName('')
      setDue('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="new-project-title" noValidate>
      <h2 id="new-project-title">New project</h2>
      <label>
        Name
        <input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="field-row">
        <label>
          Area
          <select value={area} onChange={(e) => setArea(e.target.value as Area)}>
            {AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
          </select>
        </label>
        <label>
          Start
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          Due
          <input type="date" value={due} min={start} onChange={(e) => setDue(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary">Add project</button>
    </form>
  )
}

function ProjectCard({ p, inbox, now, onSave }: { p: Project; inbox: InboxItem[]; now: Date; onSave: Props['onSave'] }) {
  const [value, setValue] = useState(String(p.progress))
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const behind = isBehind(p, now)
  const expected = expectedProgress(p, now)

  async function update(e: FormEvent) {
    e.preventDefault()
    const n = Number(value)
    if (value.trim() === '' || !Number.isFinite(n) || n < 0 || n > 100) return setError('Progress is a number from 0 to 100.')
    const next = setProgress(p, n, new Date(), reason)
    // The board's teeth: an update that leaves the project behind must say why.
    if (needsReason(next, new Date())) return setError('It is still behind. Say why before saving.')
    setError('')
    try {
      await onSave(next)
      setReason('')
    } catch {
      setError('It was not saved. Try again.')
    }
  }

  return (
    <article id={`rec-${p.id}`} className={behind ? 'card project behind' : 'card project'} aria-label={p.name}>
      <div className="decision-head">
        <span className={behind ? 'status behind' : 'status'}>{behind ? 'Behind' : p.status === 'active' ? 'On track' : p.status === 'paused' ? 'Paused' : 'Done'}</span>
        <span className="tag">{AREA_LABEL[p.area]}</span>
      </div>
      <h3>{p.name}</h3>
      <p className="muted">{niceDay(p.start)} → {niceDay(p.due)}</p>
      <div className="bar" role="img" aria-label={`${p.progress}% done; expected about ${expected}%`}>
        <div className="bar-fill" style={{ width: `${p.progress}%` }} />
        {p.status === 'active' && <div className="bar-mark" style={{ left: `${expected}%` }} />}
      </div>
      <p>
        <strong>{p.progress}%</strong> <span className="muted">— expected about {expected}% by today</span>
      </p>
      {behind && <p className="error">{explainBehind(p, now)}</p>}
      {p.behindReason && <p className="muted">Reason given: {p.behindReason}</p>}
      <Filed items={inbox} projectId={p.id} />

      {p.status === 'active' && (
        <form className="stack" onSubmit={update} noValidate aria-label={`Update ${p.name}`}>
          <div className="inline-form">
            <label>
              Progress (%)
              <input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
            </label>
            <button className="primary">Update</button>
          </div>
          {(behind || needsReason(p, now)) && (
            <label>
              Why is it behind?
              <textarea rows={2} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          {error && <p role="alert" className="error">{error}</p>}
        </form>
      )}
      <div className="decision-actions">
        {p.status === 'active' && <button className="ghost" onClick={() => onSave(setStatus(p, 'paused', new Date()))}>Pause</button>}
        {p.status === 'paused' && <button className="ghost" onClick={() => onSave(setStatus(p, 'active', new Date()))}>Resume</button>}
      </div>
    </article>
  )
}
