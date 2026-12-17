import { useState } from 'react'
import { changeLabels, colourOf, currentLabels, LABEL_COLOUR_NAME, LABEL_COLOURS, renamedTasks, type Label, type LabelBook, type LabelColour } from '../labels'
import { MAX_LABEL, type Entry } from '../records'
import { labelsOf } from '../tasks'
import { ConfirmDialog } from './Confirm'

export const LabelChips = ({ names, book }: { names: string[]; book: LabelBook }) =>
  names.length ? <span className="lchips">{names.map((n) => <span key={n} className="lchip" data-c={colourOf(book, n)}>{n}</span>)}</span> : null

/** The labels of one task: tick as many as fit, or write a new one. */
export function LabelPicker({ e, title, book, onSave, onClose }: { e: Entry; title: string; book: LabelBook; onSave: (labels: string[]) => void; onClose: () => void }) {
  const [on, setOn] = useState(() => labelsOf(e))
  const [more, setMore] = useState<string[]>([])
  const [text, setText] = useState('')
  const names = [...new Set([...book.list.map((l) => l.name), ...labelsOf(e), ...more])]

  function add() {
    const name = text.trim()
    if (!name) return
    const there = names.find((n) => n.toLowerCase() === name.toLowerCase()) ?? name
    setMore([...more, there])
    setOn([...new Set([...on, there])])
    setText('')
  }
  return (
    <ConfirmDialog open title={title} onClose={onClose} actions={<>
      <button type="button" className="ghost" onClick={onClose}>Cancel</button>
      <button type="button" className="primary" onClick={() => { const t = text.trim(); onSave(t && !on.includes(t) ? [...on, t] : on) }}>Save</button>
    </>}>
      <fieldset className="lpick">
        <legend className="muted">Pick as many as fit.</legend>
        {names.map((n) => (
          <label key={n} className="check"><input type="checkbox" checked={on.includes(n)} onChange={(ev) => setOn(ev.target.checked ? [...on, n] : on.filter((x) => x !== n))} /><LabelChips names={[n]} book={book} /></label>
        ))}
      </fieldset>
      <form className="inline-form" onSubmit={(ev) => { ev.preventDefault(); add() }}>
        <label>A new label<input value={text} maxLength={MAX_LABEL} onChange={(ev) => setText(ev.target.value)} /></label>
        <button className="ghost">Add</button>
      </form>
    </ConfirmDialog>
  )
}

type Row = Label & { was?: string; key: number }

/** Every label: its name and colour. A new name is also put on the tasks that carry the old one. */
export function LabelManager({ book, latest, onSave, onClose }: { book: LabelBook; latest: Entry[]; onSave: (r: LabelBook | Entry) => Promise<void>; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => book.list.map((l, i) => ({ ...l, was: l.name, key: i })))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: number, p: Partial<Label>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const count = (name?: string) => latest.filter((e) => e.kind === 'task' && name && labelsOf(e).includes(name)).length

  async function save() {
    setError('')
    try {
      const now = new Date()
      const next = changeLabels(book, rows.map(({ name, colour }) => ({ name, colour })), now)
      setBusy(true)
      // The tasks first: if one does not save, the old name is still in the list.
      for (const t of renamedTasks(latest, new Map(rows.flatMap((r) => (r.was && r.was !== r.name.trim() ? [[r.was, r.name.trim()] as const] : []))), now)) await onSave(t)
      await onSave(next)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved. Try again.')
      setBusy(false)
    }
  }
  return (
    <ConfirmDialog open title="Labels" onClose={onClose} actions={<>
      <button type="button" className="ghost" onClick={onClose}>Cancel</button>
      <button type="button" className="primary" disabled={busy} onClick={() => void save()}>Save</button>
    </>}>
      <p className="muted">A label taken out of this list stays on the tasks that have it.</p>
      <ul className="lman">
        {rows.map((r, i) => (
          <li key={r.key}>
            <span className="lchip" data-c={r.colour} aria-hidden="true">●</span>
            <input aria-label={`Name of label ${i + 1}`} value={r.name} maxLength={MAX_LABEL} onChange={(ev) => set(r.key, { name: ev.target.value })} />
            <select aria-label={`Colour of ${r.name || `label ${i + 1}`}`} value={r.colour} onChange={(ev) => set(r.key, { colour: ev.target.value as LabelColour })}>
              {LABEL_COLOURS.map((c) => <option key={c} value={c}>{LABEL_COLOUR_NAME[c]}</option>)}
            </select>
            <span className="muted small">{count(r.was)} {count(r.was) === 1 ? 'task' : 'tasks'}</span>
            <button type="button" className="ghost" aria-label={`Take out ${r.name || `label ${i + 1}`}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>✕</button>
          </li>
        ))}
      </ul>
      <button type="button" className="ghost" onClick={() => setRows([...rows, { name: '', colour: LABEL_COLOURS[rows.length % LABEL_COLOURS.length], key: Math.max(-1, ...rows.map((r) => r.key)) + 1 }])}>Add a label</button>
      {error && <p role="alert" className="error">{error}</p>}
    </ConfirmDialog>
  )
}

export const bookOf = (all: LabelBook[] | undefined) => currentLabels(all ?? [])
