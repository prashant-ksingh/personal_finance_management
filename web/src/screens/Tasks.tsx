import { SavedViews } from './Views'
import { useMemo, useState, type FormEvent } from 'react'
import { AREA_SHORT, inView } from '../area'
import { projectOpen, type Project } from '../projects'
import { latestVersions, localDay, MAX_BLOCKED, MAX_TEXT, PRIORITIES, TASK_STATUSES, type Area, type Entry, type NewEntry, type Priority, type TaskStatus } from '../records'
import { board, nextDay, OPEN_STATUSES, PRIORITY_LABEL, labelsOf, projectWork, STATUS_LABEL, taskHistory, taskRefs, todayTasks, updateTask, type TaskPatch } from '../tasks'
import { bookOf, type LabelBook } from '../labels'
import { useFound } from '../use-found'
import { ConfirmDialog } from './Confirm'
import { RecordPapers, type PaperTools } from './Papers'
import { LabelChips, LabelManager, LabelPicker } from './Labels'

const STATUS_ICON: Record<TaskStatus, string> = { backlog: '◌', todo: '○', progress: '◐', blocked: '■', done: '●', cancelled: '⊘' }
type Filter = 'all' | 'professional' | 'personal'

/** The priority mark: "!" for urgent, otherwise one to three bars. */
export function PriorityMark({ p }: { p: Priority | undefined }) {
  const level = { urgent: 4, high: 3, medium: 2, low: 1, none: 0 }[p ?? 'none']
  if (level === 4) return <span className="pri urgent" aria-hidden="true">!</span>
  return (
    <svg className={`pri p-${p ?? 'none'}`} viewBox="0 0 14 14" aria-hidden="true">
      {[0, 1, 2].map((j) => <rect key={j} x={1 + j * 4.5} y={9 - j * 3.5} width="3" height={4 + j * 3.5} rx="1" className={j < level ? 'on' : 'off'} />)}
    </svg>
  )
}

function dueLabel(due: string | undefined, today: string): string {
  if (!due) return 'No date'
  if (due === today) return 'Today'
  if (due === nextDay(today)) return 'Tomorrow'
  const [, m, d] = due.split('-').map(Number)
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`
}

interface Props {
  entries: Entry[]
  /** Latest versions, so a task can be put in a project. */
  projects?: Project[]
  /** Set when search opens a task: the tabs show everything again. */
  find?: object | null
  now: Date
  /** The owner's labels and their colours (D20). */
  labels?: LabelBook[]
  papers?: PaperTools
  onSave: (e: Entry | LabelBook) => Promise<void>
  onAdd: (e: NewEntry) => Promise<void>
}

/** Tasks as a work board: a column for each status; every chip on a card changes it. */
export function Tasks({ entries, projects = [], labels, papers, find = null, now, onSave, onAdd }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [tab, setTab] = useState<TaskStatus | 'all'>('all')
  const [label, setLabel] = useState('')
  const [priority, setPriority] = useState<Priority | ''>('')
  const [managing, setManaging] = useState(false)
  const [openId, setOpenId] = useState('')
  useFound(find, () => { setFilter('all'); setTab('all'); setLabel(''); setPriority('') })
  const book = bookOf(labels)
  const [msg, setMsg] = useState('')
  const today = localDay(now)
  const latest = useMemo(() => latestVersions(entries), [entries])
  const refs = useMemo(() => taskRefs(entries), [entries])
  const cols = useMemo(() => {
    const keep = (e: Entry) => (filter === 'all' || e.area === filter || e.area === 'both') && (!label || labelsOf(e).includes(label)) && (!priority || (e.priority ?? 'none') === priority)
    const b = board(latest)
    return Object.fromEntries(TASK_STATUSES.map((s) => [s, b[s].filter(keep)])) as Record<TaskStatus, Entry[]>
  }, [latest, filter, label, priority])
  const used = useMemo(() => [...new Set(latest.filter((e) => e.kind === 'task').flatMap(labelsOf))].sort((a, b) => a.localeCompare(b)), [latest])
  const open = OPEN_STATUSES.reduce((n, s) => n + cols[s].length, 0)

  async function change(e: Entry, patch: TaskPatch, said: string) {
    try {
      await onSave(updateTask(e, patch, new Date()))
      setMsg(`${refs.get(e.id) ?? 'Task'} · ${said}`)
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'That did not save.')
    }
  }

  return (
    <main className="tasks">
      <div className="headrow">
        <div><div className="crumb">Board · Tasks</div><h1>Tasks</h1><p className="muted">{open} open</p></div>
        <div className="chips" role="group" aria-label="Show">
          {(['all', 'professional', 'personal'] as Filter[]).map((f) => (
            <button key={f} className={`chip ${filter === f ? 'primary' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : AREA_SHORT[f]}
            </button>
          ))}
        </div>
      </div>
      <div className="tfilter" role="group" aria-label="Filter">
        <label>Label
          <select value={label} onChange={(ev) => setLabel(ev.target.value)}>
            <option value="">Any label</option>
            {used.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label>Priority
          <select value={priority} onChange={(ev) => setPriority(ev.target.value as Priority | '')}>
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </label>
        {(label || priority) && <button className="ghost" onClick={() => { setLabel(''); setPriority('') }}>Show everything</button>}
        <button className="ghost" onClick={() => setManaging(true)}>Manage labels</button>
      </div>
      <SavedViews now={{ area: filter, label, priority, status: tab }} plain={filter === 'all' && !label && !priority && tab === 'all'} onPick={(v) => { setFilter(v.area as Filter); setLabel(v.label); setPriority(v.priority as Priority | ''); setTab(v.status as TaskStatus | 'all') }} />
      <TaskWindow id={openId} entries={entries} projects={projects} book={book} papers={papers} today={today} onChange={change} onClose={() => setOpenId('')} />
      {managing && <LabelManager book={book} latest={latest} onSave={onSave} onClose={() => setManaging(false)} />}
      <StatusTabs cols={cols} tab={tab} onTab={setTab} />
      <p className="sr-live" role="status" aria-live="polite">{msg}</p>
      <div className={`tboard ${tab === 'all' ? '' : 'one'}`}>
        {TASK_STATUSES.filter((s) => tab === 'all' || tab === s).map((s) => (
          <section key={s} className="tcol" id={`col-${s}`} aria-labelledby={`colh-${s}`}>
            <div className="tch">
              <span className={`st st-${s}`} aria-hidden="true">{STATUS_ICON[s]}</span>
              <h2 id={`colh-${s}`}>{STATUS_LABEL[s]}</h2>
              <span className="cnt">{cols[s].length}</span>
            </div>
            {cols[s].map((e) => <TaskCard key={e.id} e={e} ref_={refs.get(e.id) ?? ''} today={today} projects={projects} book={book} onOpen={() => setOpenId(e.id)} onChange={change} />)}
            {cols[s].length === 0 && <p className="muted small">Nothing here.</p>}
            {s !== 'blocked' && <NewTask status={s} area={filter === 'all' ? 'both' : filter} today={today} onAdd={onAdd} />}
          </section>
        ))}
      </div>
    </main>
  )
}

/** All, then each status with its count. */
function StatusTabs({ cols, tab, onTab }: { cols: Record<TaskStatus, Entry[]>; tab: TaskStatus | 'all'; onTab: (t: TaskStatus | 'all') => void }) {
  const all = TASK_STATUSES.reduce((n, s) => n + cols[s].length, 0)
  return (
    <div className="tjump" role="group" aria-label="Show by status">
      <button className={`tj ${tab === 'all' ? 'on' : ''}`} aria-pressed={tab === 'all'} onClick={() => onTab('all')}>All<b>{all}</b></button>
      {TASK_STATUSES.map((s) => (
        <button key={s} className={`tj ${tab === s ? 'on' : ''}`} aria-pressed={tab === s} onClick={() => onTab(s)}>
          <span className={`st st-${s}`} aria-hidden="true">{STATUS_ICON[s]}</span>{STATUS_LABEL[s]}<b>{cols[s].length}</b>
        </button>
      ))}
    </div>
  )
}

/** Blocked always says why: nothing changes until the reason is saved. */
export function BlockForm({ name, onBlock, onCancel }: { name: string; onBlock: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  function submit(ev: FormEvent) {
    ev.preventDefault()
    if (!reason.trim()) return setError('Say what is blocking it.')
    onBlock(reason)
  }
  return (
    <form className="stack blockform" onSubmit={submit} noValidate aria-label={`Block ${name}`}>
      <label>What is blocking it?<input value={reason} maxLength={MAX_BLOCKED} spellCheck autoFocus onChange={(ev) => setReason(ev.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button className="primary">Save as blocked</button>
      </div>
    </form>
  )
}

function StatusSelect({ status, ref_, onPick }: { status: TaskStatus; ref_: string; onPick: (s: TaskStatus) => void }) {
  return (
    <label className="tchip"><span className={`st st-${status}`} aria-hidden="true">{STATUS_ICON[status]}</span>
      <select aria-label={`Status of ${ref_}`} value={status} onChange={(ev) => onPick(ev.target.value as TaskStatus)}>
        {TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
    </label>
  )
}

/** A project's tasks, as a list or as the board, with the same status tabs (D21). */
export function WorkItems({ project, entries, labels, papers, now, onSave, onAdd }: { project: Project; entries: Entry[]; labels?: LabelBook[]; papers?: PaperTools; now: Date; onSave: Props['onSave']; onAdd: Props['onAdd'] }) {
  const [mode, setMode] = useState<'list' | 'board'>('list')
  const [openId, setOpenId] = useState('')
  const book = bookOf(labels)
  const [tab, setTab] = useState<TaskStatus | 'all'>('all')
  const [msg, setMsg] = useState('')
  const today = localDay(now)
  const refs = useMemo(() => taskRefs(entries), [entries])
  const work = useMemo(() => projectWork(latestVersions(entries), project.id), [entries, project.id])
  const cols = useMemo(() => board(work.items), [work])
  const shown = TASK_STATUSES.filter((s) => tab === 'all' || tab === s)

  async function change(e: Entry, patch: TaskPatch, said: string) {
    try {
      await onSave(updateTask(e, patch, new Date()))
      setMsg(`${refs.get(e.id) ?? 'Task'} · ${said}`)
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'That did not save.')
    }
  }

  return (
    <section className="stack tasks" aria-labelledby="work-title">
      <TaskWindow id={openId} entries={entries} projects={[project]} book={book} papers={papers} today={today} onChange={change} onClose={() => setOpenId('')} />
      <div className="headrow">
        <div><h2 id="work-title">Work items</h2><p className="muted">{work.total ? `${work.done} of ${work.total} done` : 'Nothing yet. Add the first one below.'}</p></div>
        <div className="chips" role="group" aria-label="Show as">
          {(['list', 'board'] as const).map((m) => <button key={m} className={`chip ${mode === m ? 'primary' : ''}`} aria-pressed={mode === m} onClick={() => setMode(m)}>{m === 'list' ? 'List' : 'Board'}</button>)}
        </div>
      </div>
      <StatusTabs cols={cols} tab={tab} onTab={setTab} />
      <p className="sr-live" role="status" aria-live="polite">{msg}</p>
      {mode === 'list' ? (
        <ul className="card wlist">
          {shown.flatMap((s) => cols[s]).map((e) => <WorkRow key={e.id} e={e} book={book} onOpen={() => setOpenId(e.id)} ref_={refs.get(e.id) ?? ''} today={today} onChange={change} />)}
          {shown.every((s) => cols[s].length === 0) && <li className="muted">Nothing here.</li>}
        </ul>
      ) : (
        <div className={`tboard ${tab === 'all' ? '' : 'one'}`}>
          {shown.map((s) => (
            <section key={s} className="tcol" aria-labelledby={`workh-${s}`}>
              <div className="tch"><span className={`st st-${s}`} aria-hidden="true">{STATUS_ICON[s]}</span><h3 id={`workh-${s}`}>{STATUS_LABEL[s]}</h3><span className="cnt">{cols[s].length}</span></div>
              {cols[s].map((e) => <TaskCard key={e.id} e={e} ref_={refs.get(e.id) ?? ''} today={today} projects={[]} book={book} onOpen={() => setOpenId(e.id)} onChange={change} />)}
              {cols[s].length === 0 && <p className="muted small">Nothing here.</p>}
            </section>
          ))}
        </div>
      )}
      <NewTask status={tab === 'all' || tab === 'blocked' ? 'todo' : tab} area={project.area} today={today} onAdd={(e) => onAdd({ ...e, projectId: project.id })} />
    </section>
  )
}

/** One task with everything about it: its words, notes, papers and what happened to it. */
function TaskWindow({ id, entries, projects, book, papers, today, onChange, onClose }: { id: string; entries: Entry[]; projects: Project[]; book: LabelBook; papers?: PaperTools; today: string; onChange: (e: Entry, p: TaskPatch, said: string) => void; onClose: () => void }) {
  const e = latestVersions(entries).find((x) => x.id === id)
  return e ? <TaskForm key={e.id} e={e} ref_={taskRefs(entries).get(id) ?? 'Task'} history={taskHistory(entries, id)} project={projects.find((p) => p.id === e.projectId)?.name} book={book} papers={papers} today={today} onChange={onChange} onClose={onClose} /> : null
}

function TaskForm({ e, ref_, history, project, book, papers, today, onChange, onClose }: { e: Entry; ref_: string; history: { at: string; words: string }[]; project?: string; book: LabelBook; papers?: PaperTools; today: string; onChange: (e: Entry, p: TaskPatch, said: string) => void; onClose: () => void }) {
  const [text, setText] = useState(e.text)
  const [notes, setNotes] = useState(e.notes ?? '')
  const changed = text.trim() !== e.text || notes.trim() !== (e.notes ?? '')
  const facts: [string, string][] = [
    ['Status', STATUS_LABEL[e.status ?? 'todo'] + (e.blockedReason ? `: ${e.blockedReason}` : '')],
    ['Priority', PRIORITY_LABEL[e.priority ?? 'none']],
    ['Due', e.due ? dueLabel(e.due, today) : 'No date'],
    ['Area', AREA_SHORT[e.area]],
    ...(project ? [['Project', project] as [string, string]] : []),
  ]
  return (
    <ConfirmDialog open title={ref_} onClose={onClose} actions={<>
      <button type="button" className="ghost" onClick={onClose}>{changed ? 'Close without saving' : 'Close'}</button>
      <button type="button" className="primary" disabled={!changed || !text.trim()} onClick={() => { onChange(e, { text, notes }, 'saved'); onClose() }}>Save</button>
    </>}>
      <label>The task<textarea rows={2} value={text} maxLength={MAX_TEXT} onChange={(ev) => setText(ev.target.value)} /></label>
      <label>Notes<textarea rows={4} value={notes} maxLength={MAX_TEXT} onChange={(ev) => setNotes(ev.target.value)} /></label>
      <dl className="facts pendfacts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <LabelChips names={labelsOf(e)} book={book} />
      <RecordPapers id={e.id} tools={papers} />
      <section aria-label="History">
        <h3>History</h3>
        <ul className="thist">{history.map((h, i) => <li key={i}><time className="muted">{new Date(h.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}</time> {h.words}</li>)}</ul>
      </section>
    </ConfirmDialog>
  )
}

function WorkRow({ e, book, ref_, today, onOpen, onChange }: { onOpen: () => void; e: Entry; book: LabelBook; ref_: string; today: string; onChange: (e: Entry, p: TaskPatch, said: string) => void }) {
  const [blocking, setBlocking] = useState(false)
  const status = e.status ?? 'todo'
  return (
    <li aria-label={`${ref_} ${e.text}`}>
      <div className="wrow">
        <span className="tt">
          <button type="button" className={`text open-row ${status === 'done' || status === 'cancelled' ? 'strike' : ''}`} aria-label={`Open ${ref_}`} onClick={onOpen}>{e.text}</button>
          <span className="tmeta"><PriorityMark p={e.priority} />{[ref_, e.due && `due ${dueLabel(e.due, today)}`].filter(Boolean).join(' · ')}</span>
          <LabelChips names={labelsOf(e)} book={book} />
          {e.blockedReason && <span className="blockedby">Blocked: {e.blockedReason}</span>}
        </span>
        <StatusSelect status={status} ref_={ref_} onPick={(s) => (s === 'blocked' ? setBlocking(true) : onChange(e, { status: s }, STATUS_LABEL[s]))} />
      </div>
      {blocking && <BlockForm name={ref_} onCancel={() => setBlocking(false)} onBlock={(r) => { setBlocking(false); onChange(e, { status: 'blocked', blockedReason: r }, 'Blocked') }} />}
    </li>
  )
}

function TaskCard({ e, ref_, today, projects, book, onOpen, onChange }: { onOpen: () => void; e: Entry; ref_: string; today: string; projects: Project[]; book: LabelBook; onChange: (e: Entry, p: TaskPatch, said: string) => void }) {
  const [blocking, setBlocking] = useState(false)
  const [labelling, setLabelling] = useState(false)
  const choices = projects.filter((p) => projectOpen(p) || p.id === e.projectId)
  const status = e.status ?? 'todo'
  const shut = status === 'done' || status === 'cancelled'
  const dueOpts = Array.from(new Set([today, nextDay(today), e.due].filter(Boolean) as string[]))
  return (
    <article className="tcard" id={`rec-${e.id}`} aria-label={`${ref_} ${e.text}`}>
      <div className="tid"><span>{ref_}</span><span className={`atag ${e.area}`}>{AREA_SHORT[e.area]}</span></div>
      <button type="button" className={`ttl text open-row ${shut ? 'strike' : ''}`} aria-label={`Open ${ref_}`} onClick={onOpen}>{e.text}{e.notes && <span className="muted" title="Has notes"> ✎</span>}</button>
      {e.blockedReason && <p className="blockedby">Blocked: {e.blockedReason}</p>}
      {blocking && <BlockForm name={ref_} onCancel={() => setBlocking(false)} onBlock={(r) => { setBlocking(false); onChange(e, { status: 'blocked', blockedReason: r }, 'Blocked') }} />}
      <div className="tchips">
        <StatusSelect status={status} ref_={ref_} onPick={(s) => (s === 'blocked' ? setBlocking(true) : onChange(e, { status: s }, STATUS_LABEL[s]))} />
        <label className="tchip"><PriorityMark p={e.priority} />
          <select aria-label={`Priority of ${ref_}`} value={e.priority ?? 'none'} onChange={(ev) => onChange(e, { priority: ev.target.value as Priority }, `${PRIORITY_LABEL[ev.target.value as Priority]} priority`)}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </label>
        <label className="tchip"><span aria-hidden="true">📅</span>
          <select aria-label={`Due day of ${ref_}`} value={e.due ?? ''} onChange={(ev) => onChange(e, { due: ev.target.value || null }, ev.target.value ? `due ${dueLabel(ev.target.value, today)}` : 'no date')}>
            <option value="">No date</option>
            {dueOpts.map((d) => <option key={d} value={d}>{dueLabel(d, today)}</option>)}
          </select>
          <input type="date" className="tdate" aria-label={`Pick a due day for ${ref_}`} value={e.due ?? ''} onChange={(ev) => ev.target.value && onChange(e, { due: ev.target.value }, `due ${dueLabel(ev.target.value, today)}`)} />
        </label>
        <button type="button" className="tchip lb" aria-label={`Labels of ${ref_}: ${labelsOf(e).join(', ') || 'none'}`} onClick={() => setLabelling(true)}>
          {labelsOf(e).length ? <LabelChips names={labelsOf(e)} book={book} /> : <><span aria-hidden="true">🏷️</span>Label</>}
        </button>
        {labelling && <LabelPicker e={e} title={`Labels of ${ref_}`} book={book} onClose={() => setLabelling(false)} onSave={(l) => { setLabelling(false); onChange(e, { labels: l }, l.join(', ') || 'no label') }} />}
        {choices.length > 0 && (
          <label className="tchip"><span aria-hidden="true">▤</span>
            <select aria-label={`Project of ${ref_}`} value={e.projectId ?? ''} onChange={(ev) => onChange(e, { projectId: ev.target.value || null }, choices.find((p) => p.id === ev.target.value)?.name ?? 'no project')}>
              <option value="">No project</option>
              {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
      </div>
    </article>
  )
}

function NewTask({ status, area, today, onAdd }: { status: TaskStatus; area: Area; today: string; onAdd: (e: NewEntry) => Promise<void> }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  return (
    <form className="tnew" onSubmit={async (ev) => {
      ev.preventDefault()
      const t = text.trim()
      if (!t) { setErr('Write the task first.'); return }
      setText(''); setErr('')
      try {
        await onAdd({ area, kind: 'task', text: t, status, due: status === 'todo' || status === 'progress' ? today : undefined })
      } catch (e) { setText(t); setErr(e instanceof Error ? e.message : 'That did not save.') }
    }}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`＋ New task in ${STATUS_LABEL[status]}`} aria-label={`New task in ${STATUS_LABEL[status]}`} spellCheck maxLength={2000} />
      {err && <span className="err" role="alert">{err}</span>}
    </form>
  )
}

/** Today's tasks on the home screen: tick to finish, move to tomorrow, open the board. */
export function TodayTasksCard({ entries, area = 'both', now, onSave, onBoard }: { entries: Entry[]; area?: Area; now: Date; onSave: (e: Entry) => Promise<void>; onBoard: () => void }) {
  const today = localDay(now)
  const latest = useMemo(() => latestVersions(entries), [entries])
  const refs = useMemo(() => taskRefs(entries), [entries])
  const list = todayTasks(latest, today).filter((e) => inView(area, e.area))
  const done = list.filter((e) => e.status === 'done').length
  const [msg, setMsg] = useState('')
  const pct = list.length ? done / list.length : 0
  return (
    <article className="card ttoday" aria-labelledby="tt-title">
      <div className="ttop">
        <div><h2 id="tt-title">Today's tasks</h2><p className="muted small">{done} of {list.length} done</p></div>
        <svg className="ring" viewBox="0 0 46 46" aria-hidden="true"><circle className="bg" cx="23" cy="23" r="18" /><circle className="fg" cx="23" cy="23" r="18" strokeDasharray="113.1" strokeDashoffset={113.1 * (1 - pct)} transform="rotate(-90 23 23)" /></svg>
      </div>
      {list.length === 0 && <p className="muted">Nothing due today.</p>}
      <ul className="tlist">
        {list.map((e) => {
          const isDone = e.status === 'done'
          return (
            <li key={e.id} className={isDone ? 'done' : ''}>
              <button className="tick" aria-pressed={isDone} aria-label={`${isDone ? 'Not done' : 'Done'}: ${e.text}`}
                onClick={async () => { await onSave(updateTask(e, { status: isDone ? 'todo' : 'done' }, new Date())); setMsg(isDone ? 'Back to Todo' : 'Done · nice') }}>
                <span className="tbox" aria-hidden="true">✓</span>
              </button>
              <span className="tt">{e.text}<span className="tmeta"><PriorityMark p={e.priority} />{refs.get(e.id)}{e.status === 'progress' ? ' · In progress' : e.status === 'blocked' ? ` · Blocked: ${e.blockedReason}` : ''}</span></span>
              <span className={`atag ${e.area}`}>{AREA_SHORT[e.area]}</span>
              {!isDone && <button className="later" aria-label={`Move to tomorrow: ${e.text}`} onClick={async () => { await onSave(updateTask(e, { due: nextDay(today) }, new Date())); setMsg('Moved to tomorrow') }}>Tomorrow</button>}
            </li>
          )
        })}
      </ul>
      <div className="tfoot"><span className="muted small" role="status" aria-live="polite">{msg}</span><button className="chip" onClick={onBoard}>Board ›</button></div>
    </article>
  )
}
