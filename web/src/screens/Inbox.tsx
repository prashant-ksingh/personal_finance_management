import { useState, type FormEvent } from 'react'
import type { BoardRecord } from '../decisions'
import { changeInbox, IDEA_LABEL, IDEAS, INBOX_STATUS_LABEL, INBOX_STATUSES, inboxList, newInbox, readShared, readTags, sameLink, sourceOf, wordsOf, type Idea, type InboxItem, type InboxStatus } from '../inbox'
import type { Project } from '../projects'
import { AREA_LABEL, AREAS, localDay, MAX_TEXT, newEntry, type Area } from '../records'
import { ConfirmDialog } from './Confirm'

interface Props {
  items: InboxItem[]
  projects: Project[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
  /** A search result that was opened. */
  findId?: string
}

const niceDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const words = (err: unknown) => (err instanceof Error ? err.message : 'It was not saved. Try again.')

export function Inbox({ items, projects, now, onSave, findId }: Props) {
  const found = inboxList(items).find((i) => i.id === findId)
  const [status, setStatus] = useState<InboxStatus>(found?.status ?? 'new')
  const [idea, setIdea] = useState<Idea | ''>('')
  const [seen, setSeen] = useState(findId)
  if (findId !== seen) {
    setSeen(findId)
    if (found) {
      setStatus(found.status)
      setIdea('')
    }
  }
  const [msg, setMsg] = useState('')
  const all = inboxList(items)
  const shown = all.filter((i) => i.status === status && (!idea || i.idea === idea))

  return (
    <main className="home">
      <AddBox items={items} onSave={onSave} />
      <div className="life-head">
        <div className="chips" role="group" aria-label="Show">
          {INBOX_STATUSES.map((s) => (
            <button key={s} className={s === status ? 'chip primary' : 'chip'} aria-pressed={s === status} onClick={() => setStatus(s)}>
              {INBOX_STATUS_LABEL[s]} {all.filter((i) => i.status === s).length}
            </button>
          ))}
        </div>
        <label className="pill">
          Idea for
          <select value={idea} onChange={(e) => setIdea(e.target.value as Idea | '')}>
            <option value="">Anything</option>
            {IDEAS.map((i) => <option key={i} value={i}>{IDEA_LABEL[i]}</option>)}
          </select>
        </label>
      </div>
      <p className="visually-hidden" role="status">{msg}</p>
      {shown.length === 0 && <p className="card muted">{status === 'new' ? 'Nothing waiting. Paste a link above, or share one from your phone.' : 'Nothing here.'}</p>}
      {shown.map((i) => <ItemCard key={i.id} i={i} projects={projects} now={now} onSave={onSave} onDone={setMsg} />)}
    </main>
  )
}

function AddBox({ items, onSave }: Pick<Props, 'items' | 'onSave'>) {
  const [text, setText] = useState('')
  const [idea, setIdea] = useState<Idea | ''>('')
  const [tags, setTags] = useState('')
  const [area, setArea] = useState<Area>('personal')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const read = readShared(text)
  const before = sameLink(items, read.url)

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const item = newInbox({ ...read, idea: idea || undefined, tags: readTags(tags), area }, new Date(), crypto.randomUUID())
      setError('')
      setBusy(true)
      await onSave(item)
      // Something typed while it was being saved stays.
      setText((t) => (t === text ? '' : t))
      setTags((t) => (t === tags ? '' : t))
      setIdea((i) => (i === idea ? '' : i))
    } catch (err) {
      setError(words(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-labelledby="inbox-add">
      <h2 id="inbox-add">Keep something</h2>
      <label>
        Paste a link, or write anything
        <textarea rows={3} value={text} placeholder="https://www.instagram.com/reel/…" onChange={(e) => setText(e.target.value)} />
      </label>
      {read.url && <p className="muted small in-read">{sourceOf(read.url)} · {read.title}{before && <strong> · Already in the Inbox ({INBOX_STATUS_LABEL[before.status]})</strong>}</p>}
      <IdeaChips value={idea} onChange={setIdea} />
      <div className="field-row">
        <label>Tags (optional)<input value={tags} placeholder="garden, diy" onChange={(e) => setTags(e.target.value)} /></label>
        <AreaSelect value={area} onChange={setArea} />
      </div>
      <p className="muted small">Only the link and your words are kept, sealed. The board never opens the link by itself.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary life-plan" disabled={busy}>Keep it</button>
    </form>
  )
}

function IdeaChips({ value, onChange }: { value: Idea | ''; onChange: (v: Idea | '') => void }) {
  return (
    <div className="chips in-ideas" role="group" aria-label="Idea for">
      <span aria-hidden="true">Idea for</span>
      {IDEAS.map((i) => <button key={i} type="button" className={i === value ? 'chip primary' : 'chip'} aria-pressed={i === value} onClick={() => onChange(i === value ? '' : i)}>{IDEA_LABEL[i]}</button>)}
    </div>
  )
}
const AreaSelect = ({ value, onChange }: { value: Area; onChange: (a: Area) => void }) => (
  <label>Area<select value={value} onChange={(e) => onChange(e.target.value as Area)}>{AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}</select></label>
)

type Open = 'edit' | 'plan' | 'project' | null

function ItemCard({ i, projects, now, onSave, onDone }: { i: InboxItem & { since: string }; projects: Project[]; now: Date; onSave: Props['onSave']; onDone: (msg: string) => void }) {
  const [open, setOpen] = useState<Open>(null)
  const [error, setError] = useState('')
  const project = projects.find((p) => p.id === i.projectId)
  const { since, ...item } = i

  async function run(work: () => Promise<void>, done: string) {
    try {
      setError('')
      await work()
      setOpen(null)
      onDone(done)
    } catch (err) {
      setError(words(err))
    }
  }
  /** The new record first, then the item says what it became. */
  const turn = (kind: 'task' | 'note' | 'schedule', more: { day?: string; time?: string } = {}) => run(async () => {
    const text = wordsOf(item)
    const e = newEntry({ area: i.area, kind, text: text.length > MAX_TEXT ? item.title : text, ...more }, new Date(), crypto.randomUUID())
    await onSave(e)
    await onSave(changeInbox(item, { status: 'used', madeId: e.id }, new Date()))
  }, `${i.title}: ${kind === 'task' ? 'now a task' : kind === 'note' ? 'now a note' : 'planned'}`)

  return (
    <article className="card stack" id={`rec-${i.id}`} aria-label={i.title}>
      <div className="row">
        <span className="tag">{[i.url ? sourceOf(i.url) : 'Note', niceDay(since), AREA_LABEL[i.area]].join(' · ')}</span>
        {i.idea && <span className="kind">{IDEA_LABEL[i.idea]}</span>}
      </div>
      <h3 className="in-title">{i.url ? <a href={i.url} target="_blank" rel="noopener noreferrer">{i.title}<span aria-hidden="true"> ↗</span></a> : i.title}</h3>
      {i.note && <p className="in-note">{i.note}</p>}
      {(i.tags.length > 0 || project) && <p className="muted small">{[...i.tags.map((t) => `#${t}`), project && `Project: ${project.name}`].filter(Boolean).join('  ')}</p>}
      <div className="chips" role="group" aria-label={`What to do with ${i.title}`}>
        {i.status === 'new' && (
          <>
            <button className="chip" onClick={() => void turn('task')}>Make a task</button>
            <button className="chip" aria-expanded={open === 'plan'} onClick={() => setOpen(open === 'plan' ? null : 'plan')}>Plan a time</button>
            <button className="chip" onClick={() => void turn('note')}>Make a note</button>
            <button className="chip" aria-expanded={open === 'project'} onClick={() => setOpen(open === 'project' ? null : 'project')}>File under a project</button>
          </>
        )}
        <button className="chip" onClick={() => setOpen('edit')}>Edit</button>
        {i.status === 'new'
          ? <button className="chip" onClick={() => void run(() => onSave(changeInbox(item, { status: 'away' }, new Date())), `${i.title}: put away`)}>Put away</button>
          : <button className="chip" onClick={() => void run(() => onSave(changeInbox(item, { status: 'new' }, new Date())), `${i.title}: back in New`)}>Back to New</button>}
      </div>
      {open === 'plan' && <PlanForm now={now} onPlan={(day, time) => void turn('schedule', { day, time })} />}
      {open === 'project' && (
        <form className="inline-form" noValidate onSubmit={(e) => {
          e.preventDefault()
          const projectId = new FormData(e.currentTarget).get('project') as string
          if (!projectId) return setError('Pick a project.')
          void run(() => onSave(changeInbox(item, { status: 'used', projectId }, new Date())), `${i.title}: filed`)
        }}>
          <label>Project<select name="project" defaultValue=""><option value="">Choose…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <button className="primary">File it</button>
        </form>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      {open === 'edit' && <EditDialog i={item} onSave={onSave} onClose={() => setOpen(null)} />}
    </article>
  )
}

function PlanForm({ now, onPlan }: { now: Date; onPlan: (day: string, time: string) => void }) {
  const [day, setDay] = useState(localDay(now))
  const [time, setTime] = useState('18:00')
  return (
    <form className="inline-form" noValidate onSubmit={(e) => { e.preventDefault(); if (day && time) onPlan(day, time) }}>
      <label>Day<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
      <label>Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <button className="primary">Plan it</button>
    </form>
  )
}

function EditDialog({ i, onSave, onClose }: { i: InboxItem; onSave: Props['onSave']; onClose: () => void }) {
  const [title, setTitle] = useState(i.title)
  const [note, setNote] = useState(i.note)
  const [idea, setIdea] = useState<Idea | ''>(i.idea ?? '')
  const [tags, setTags] = useState(i.tags.join(', '))
  const [area, setArea] = useState(i.area)
  const [error, setError] = useState('')
  async function save() {
    try {
      await onSave(changeInbox(i, { title, note, idea: idea || undefined, tags: readTags(tags), area }, new Date()))
      onClose()
    } catch (err) {
      setError(words(err))
    }
  }
  return (
    <ConfirmDialog open title="Change it" onClose={onClose} actions={<><button className="primary" onClick={() => void save()}>Save</button><button className="ghost" onClick={onClose}>Cancel</button></>}>
      <label>Title<input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Note<textarea rows={4} value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} /></label>
      <IdeaChips value={idea} onChange={setIdea} />
      <label>Tags<input value={tags} onChange={(e) => setTags(e.target.value)} /></label>
      <AreaSelect value={area} onChange={setArea} />
      {error && <p role="alert" className="error">{error}</p>}
    </ConfirmDialog>
  )
}

/** On a project's card: what was filed under it. */
export function Filed({ items, projectId }: { items: InboxItem[]; projectId: string }) {
  const mine = inboxList(items).filter((i) => i.projectId === projectId)
  if (!mine.length) return null
  return (
    <section aria-label="From the Inbox">
      <p className="tag">From the Inbox</p>
      <ul className="life-list">
        {mine.map((i) => <li key={i.id}>{i.url ? <a className="in-link" href={i.url} target="_blank" rel="noopener noreferrer">{i.title}<span aria-hidden="true"> ↗</span></a> : i.title}</li>)}
      </ul>
    </section>
  )
}
