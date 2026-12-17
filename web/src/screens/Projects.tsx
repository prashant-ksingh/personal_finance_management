import { RecordPapers, type PaperTools } from './Papers'
import { useState, type FormEvent } from 'react'
import type { LabelBook } from '../labels'
import { latest, type BoardRecord } from '../decisions'
import type { InboxItem } from '../inbox'
import { expectedProgress, explainBehind, isBehind, needsReason, newProject, PROJECT_STATUS_LABEL, PROJECT_STATUSES, setProgress, setStatus, type Project, type ProjectStatus } from '../projects'
import { AREA_LABEL, AREAS, latestVersions, localDay, MAX_TEXT, type Area, type Entry, type NewEntry } from '../records'
import { projectWork } from '../tasks'
import { useFound } from '../use-found'
import { Filed } from './Inbox'
import { BlockForm, WorkItems } from './Tasks'

interface Props {
  projects: Project[]
  /** Links filed under a project from the Inbox. */
  inbox: InboxItem[]
  /** All entries (every version): tasks can belong to a project. */
  entries?: Entry[]
  /** The owner's labels and their colours. */
  labels?: LabelBook[]
  papers?: PaperTools
  /** Set when search opens a project: the list shows everything again. */
  find?: object | null
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
  onAdd?: (e: NewEntry) => Promise<void>
}

/** Work that is going on or still to start; the rest is folded away under All. */
const RUNNING: ProjectStatus[] = ['backlog', 'todo', 'active', 'blocked']

const niceDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export function Projects({ projects, inbox, entries = [], labels, papers, find = null, now, onSave, onAdd = async () => {} }: Props) {
  const [tab, setTab] = useState<ProjectStatus | 'all'>('all')
  const [openId, setOpenId] = useState('')
  useFound(find, () => { setTab('all'); setOpenId('') })
  const all = latest(projects).sort((a, b) => a.due.localeCompare(b.due))
  const running = all.filter((p) => RUNNING.includes(p.status))
  const behind = all.filter((p) => isBehind(p, now))
  const rest = all.filter((p) => !RUNNING.includes(p.status))
  const count = (s: ProjectStatus) => all.filter((p) => p.status === s).length
  const tasks = latestVersions(entries)
  const card = (p: Project) => <ProjectCard key={p.id} p={p} inbox={inbox} work={projectWork(tasks, p.id)} now={now} onSave={onSave} onOpen={() => { setOpenId(p.id); window.scrollTo(0, 0) }} />
  const open = all.find((p) => p.id === openId)
  if (open)
    return (
      <main className="home">
        <button className="backbtn" onClick={() => setOpenId('')}>‹ Projects</button>
        <ProjectCard p={open} inbox={inbox} work={projectWork(tasks, open.id)} now={now} onSave={onSave} />
        <WorkItems project={open} entries={entries} labels={labels} papers={papers} now={now} onSave={onSave} onAdd={onAdd} />
        {papers && <div className="card stack"><RecordPapers id={open.id} tools={papers} /></div>}
      </main>
    )

  return (
    <main className="home">
      {behind.length > 0 && (
        <p className="card pushback" role="status">
          <strong>Behind: {behind.length}.</strong> {behind.map((p) => p.name).join(', ')}
        </p>
      )}
      <div className="pfil" role="group" aria-label="Show by status">
        <button className={`chip ${tab === 'all' ? 'primary' : ''}`} aria-pressed={tab === 'all'} onClick={() => setTab('all')}>All {all.length}</button>
        {PROJECT_STATUSES.filter((s) => s !== 'paused' || count(s) > 0 || tab === s).map((s) => (
          <button key={s} className={`chip ${tab === s ? 'primary' : ''}`} aria-pressed={tab === s} onClick={() => setTab(s)}>{PROJECT_STATUS_LABEL[s]} {count(s)}</button>
        ))}
      </div>
      {tab === 'all' ? (
        <section className="stack" aria-labelledby="active-title">
          <h2 id="active-title">Active projects</h2>
          {running.length ? running.map(card) : <p className="muted">No active projects.</p>}
        </section>
      ) : (
        <section className="stack" aria-labelledby="active-title">
          <h2 id="active-title">{PROJECT_STATUS_LABEL[tab]}</h2>
          {count(tab) ? all.filter((p) => p.status === tab).map(card) : <p className="muted">Nothing here.</p>}
        </section>
      )}
      <NewProject now={now} onSave={onSave} />
      {tab === 'all' && rest.length > 0 && (
        <details className="card closed">
          <summary>Paused, done and cancelled ({rest.length})</summary>
          <div className="stack">{rest.map(card)}</div>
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

function ProjectCard({ p, inbox, work, now, onSave, onOpen }: { p: Project; inbox: InboxItem[]; work: { done: number; total: number }; now: Date; onSave: Props['onSave']; onOpen?: () => void }) {
  const [blocking, setBlocking] = useState(false)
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
        <span className={behind ? 'status behind' : 'status'}>{behind ? 'Behind' : p.status === 'active' ? 'On track' : PROJECT_STATUS_LABEL[p.status]}</span>
        <span className="tag">{AREA_LABEL[p.area]}</span>
      </div>
      <h3>{p.name}</h3>
      <p className="muted">{niceDay(p.start)} → {niceDay(p.due)}</p>
      {p.blockedReason && <p className="blockedby">Blocked: {p.blockedReason}</p>}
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
        <label className="tchip">
          <select aria-label={`Status of ${p.name}`} value={p.status} onChange={(e) => {
            const s = e.target.value as ProjectStatus
            if (s === 'blocked') return setBlocking(true)
            void onSave(setStatus(p, s, new Date()))
          }}>
            {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        {onOpen && <button className="ghost" aria-label={`Work items of ${p.name}`} onClick={onOpen}>Work items{work.total ? ` ${work.done} of ${work.total}` : ''} ›</button>}
      </div>
      {blocking && <BlockForm name={p.name} onCancel={() => setBlocking(false)} onBlock={(r) => { setBlocking(false); void onSave(setStatus(p, 'blocked', new Date(), r)) }} />}
    </article>
  )
}
