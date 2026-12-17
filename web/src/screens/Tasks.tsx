import { useMemo, useState } from 'react'
import { AREA_SHORT, inView } from '../area'
import { latestVersions, localDay, PRIORITIES, TASK_STATUSES, type Area, type Entry, type NewEntry, type Priority, type TaskStatus } from '../records'
import { board, nextDay, PRIORITY_LABEL, STATUS_LABEL, SUGGESTED_LABELS, taskRefs, todayTasks, updateTask, type TaskPatch } from '../tasks'

const STATUS_ICON: Record<TaskStatus, string> = { backlog: '◌', todo: '○', progress: '◐', done: '●', cancelled: '⊘' }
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
  now: Date
  onSave: (e: Entry) => Promise<void>
  onAdd: (e: NewEntry) => Promise<void>
}

/** Tasks as a work board: five status columns; every chip on a card changes it. */
export function Tasks({ entries, now, onSave, onAdd }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [msg, setMsg] = useState('')
  const today = localDay(now)
  const latest = useMemo(() => latestVersions(entries), [entries])
  const refs = useMemo(() => taskRefs(entries), [entries])
  const cols = useMemo(() => {
    const keep = (e: Entry) => filter === 'all' || e.area === filter || e.area === 'both'
    const b = board(latest)
    return Object.fromEntries(TASK_STATUSES.map((s) => [s, b[s].filter(keep)])) as Record<TaskStatus, Entry[]>
  }, [latest, filter])
  const open = cols.backlog.length + cols.todo.length + cols.progress.length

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
      <nav className="tjump" aria-label="Columns">
        {TASK_STATUSES.map((s) => (
          <a key={s} className="tj" href={`#col-${s}`} onClick={(ev) => { ev.preventDefault(); document.getElementById(`col-${s}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>
            <span className={`st st-${s}`} aria-hidden="true">{STATUS_ICON[s]}</span>{STATUS_LABEL[s]}<b>{cols[s].length}</b>
          </a>
        ))}
      </nav>
      <p className="sr-live" role="status" aria-live="polite">{msg}</p>
      <div className="tboard">
        {TASK_STATUSES.map((s) => (
          <section key={s} className="tcol" id={`col-${s}`} aria-labelledby={`colh-${s}`}>
            <div className="tch">
              <span className={`st st-${s}`} aria-hidden="true">{STATUS_ICON[s]}</span>
              <h2 id={`colh-${s}`}>{STATUS_LABEL[s]}</h2>
              <span className="cnt">{cols[s].length}</span>
            </div>
            {cols[s].map((e) => <TaskCard key={e.id} e={e} ref_={refs.get(e.id) ?? ''} today={today} onChange={change} />)}
            {cols[s].length === 0 && <p className="muted small">Nothing here.</p>}
            <NewTask status={s} area={filter === 'all' ? 'both' : filter} today={today} onAdd={onAdd} />
          </section>
        ))}
      </div>
    </main>
  )
}

function TaskCard({ e, ref_, today, onChange }: { e: Entry; ref_: string; today: string; onChange: (e: Entry, p: TaskPatch, said: string) => void }) {
  const status = e.status ?? 'todo'
  const shut = status === 'done' || status === 'cancelled'
  const dueOpts = Array.from(new Set([today, nextDay(today), e.due].filter(Boolean) as string[]))
  return (
    <article className="tcard" id={`rec-${e.id}`} aria-label={`${ref_} ${e.text}`}>
      <div className="tid"><span>{ref_}</span><span className={`atag ${e.area}`}>{AREA_SHORT[e.area]}</span></div>
      <div className={`ttl ${shut ? 'strike' : ''}`}>{e.text}</div>
      <div className="tchips">
        <label className="tchip"><span className={`st st-${status}`} aria-hidden="true">{STATUS_ICON[status]}</span>
          <select aria-label={`Status of ${ref_}`} value={status} onChange={(ev) => onChange(e, { status: ev.target.value as TaskStatus }, STATUS_LABEL[ev.target.value as TaskStatus])}>
            {TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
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
        <label className="tchip lb"><span aria-hidden="true">🏷️</span>
          <select aria-label={`Label of ${ref_}`} value={e.label ?? ''} onChange={(ev) => onChange(e, { label: ev.target.value || null }, ev.target.value || 'no label')}>
            <option value="">No label</option>
            {Array.from(new Set([...SUGGESTED_LABELS, ...(e.label ? [e.label] : [])])).map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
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
              <span className="tt">{e.text}<span className="tmeta"><PriorityMark p={e.priority} />{refs.get(e.id)}{e.status === 'progress' ? ' · In progress' : ''}</span></span>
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
