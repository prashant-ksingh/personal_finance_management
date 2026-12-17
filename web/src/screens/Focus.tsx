import { useEffect, useState } from 'react'
import { clockWords, FOCUS_MINUTES, keptFocus, secondsLeft, type Focus } from '../focus'
import type { Entry } from '../records'
import { updateTask } from '../tasks'

/** One task, one clock. `tasks`: today's tasks that are still open. */
export function FocusCard({ tasks, all, onSave }: { tasks: Entry[]; all: Entry[]; onSave: (e: Entry) => Promise<void> }) {
  const [focus, setFocus] = useState(() => keptFocus.get())
  const [now, setNow] = useState(() => new Date())
  const [taskId, setTaskId] = useState('')
  const [minutes, setMinutes] = useState<number>(25)
  const left = focus ? secondsLeft(focus, now) : 0
  const ticking = left > 0
  useEffect(() => {
    if (!ticking) return
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [ticking])

  function set(f: Focus | null) {
    keptFocus.set(f)
    setNow(new Date())
    setFocus(f)
  }
  const task = focus && all.find((e) => e.id === focus.taskId)
  const name = task?.text ?? 'One thing'
  const share = focus ? left / (focus.minutes * 60) : 1

  return (
    <article className="card focus" aria-labelledby="focus-title">
      <h2 id="focus-title">Focus</h2>
      {!focus && (
        <form onSubmit={(e) => { e.preventDefault(); set({ taskId, start: new Date().toISOString(), minutes }) }}>
          <label>On<select value={taskId} onChange={(e) => setTaskId(e.target.value)}>
            <option value="">One thing, any</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.text.slice(0, 60)}</option>)}
          </select></label>
          <div className="chips" role="group" aria-label="Minutes">
            {FOCUS_MINUTES.map((m) => <button key={m} type="button" className={`chip ${m === minutes ? 'primary' : ''}`} aria-pressed={m === minutes} onClick={() => setMinutes(m)}>{m} min</button>)}
          </div>
          <button className="primary">Start</button>
        </form>
      )}
      {focus && (
        <div className="focus-on">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="44" className="track" />
            <circle cx="50" cy="50" r="44" className="run" pathLength={100} strokeDasharray={`${share * 100} 100`} transform="rotate(-90 50 50)" />
          </svg>
          <div>
            <p className="stat" role="timer">{clockWords(left)}</p>
            <p>{name}</p>
            <p role="status">{left === 0 ? 'Time is up.' : ''}</p>
          </div>
          <div className="chips">
            {left === 0 && <button type="button" className="chip" onClick={() => set({ ...focus, start: new Date().toISOString(), minutes: 5 })}>5 more</button>}
            {task && task.status !== 'done' && <button type="button" className={`chip ${left === 0 ? 'primary' : ''}`} onClick={() => void onSave(updateTask(task, { status: 'done' }, new Date())).then(() => set(null))}>Task done</button>}
            <button type="button" className="chip" onClick={() => set(null)}>{left === 0 ? 'Close' : 'Stop'}</button>
          </div>
        </div>
      )}
    </article>
  )
}
