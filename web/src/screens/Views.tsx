import { useState, type FormEvent } from 'react'
import { addView, keptViews, MAX_VIEW_NAME, sameView, type TaskView } from '../views'

/** The saved views of the task board, and the one being looked at now, to keep under a name. */
export function SavedViews({ now, plain, onPick }: { now: Omit<TaskView, 'name'>; plain: boolean; onPick: (v: TaskView) => void }) {
  const [all, setAll] = useState(() => keptViews.get())
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const keep = (next: TaskView[]) => { keptViews.set(next); setAll(next) }
  const known = all.some((v) => sameView(v, now))

  function submit(e: FormEvent) {
    e.preventDefault()
    try {
      keep(addView(all, { ...now, name }))
      setNaming(false)
      setName('')
      setError('')
    } catch (x) {
      setError((x as Error).message)
    }
  }
  if (!all.length && plain) return null
  return (
    <div className="views" role="group" aria-label="Saved views">
      {all.map((v) => (
        <span key={v.name} className="view">
          <button type="button" className={sameView(v, now) ? 'chip primary' : 'chip'} aria-pressed={sameView(v, now)} onClick={() => onPick(v)}>{v.name}</button>
          <button type="button" className="ghost" aria-label={`Take away the view ${v.name}`} onClick={() => keep(all.filter((x) => x !== v))}>×</button>
        </span>
      ))}
      {!plain && !known && !naming && <button type="button" className="ghost" onClick={() => setNaming(true)}>Save this view</button>}
      {naming && (
        <form onSubmit={submit}>
          <label>Name of the view<input value={name} maxLength={MAX_VIEW_NAME} autoFocus onChange={(e) => setName(e.target.value)} /></label>
          <button className="primary">Save</button>
          <button type="button" className="ghost" onClick={() => { setNaming(false); setError('') }}>Cancel</button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      )}
    </div>
  )
}
