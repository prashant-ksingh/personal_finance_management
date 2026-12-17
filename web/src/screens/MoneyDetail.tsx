import { useState, type FormEvent } from 'react'
import { AREA_SHORT, AREA_VIEWS } from '../area'
import type { BoardRecord } from '../decisions'
import type { FileMeta } from '../files'
import type { Person } from '../people'
import { CATEGORIES, CATEGORY_LABEL, editMoney, formatRupees, MAX_TEXT, MAX_WHY, METHOD_LABEL, METHODS, parseRupees, type Area, type Category, type Entry, type Method } from '../records'
import { ConfirmDialog } from './Confirm'

const dayWords = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

/** One spend, or money got: everything about it, its bills, and an edit form (an edit is a new version). */
export function MoneyDetail({ entry, people, bills, onSave, onClose, onShow, onAddBill }: {
  entry: Entry
  people: Person[]
  bills: FileMeta[]
  onSave: (r: BoardRecord) => Promise<void>
  onClose: () => void
  onShow?: (m: FileMeta) => void
  onAddBill?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const person = people.find((p) => p.id === entry.personId)
  const got = entry.kind === 'received'
  const rows: [string, string][] = [
    ['Amount', `${got ? '+' : ''}${formatRupees(entry.amount ?? 0)}`],
    ['Day', dayWords(entry.day)],
    ...(got ? [] : ([['Category', entry.category ? CATEGORY_LABEL[entry.category] : 'Other']] as [string, string][])),
    ['Area', AREA_SHORT[entry.area]],
    ['Paid by', entry.method ? METHOD_LABEL[entry.method] : 'Not written'],
    ['Person', person?.name ?? 'Nobody'],
    ['Reason', entry.why ?? 'Not written'],
    ['Comment', entry.notes ?? 'Not written'],
    ...(got ? [] : ([['Needed?', entry.necessary === undefined ? 'Not answered' : entry.necessary ? 'Yes' : 'No']] as [string, string][])),
    ...(entry.overReason ? ([['Over a limit because', entry.overReason]] as [string, string][]) : []),
  ]
  return (
    <ConfirmDialog
      open
      title={entry.text || (got ? 'Money got' : 'Spend')}
      onClose={onClose}
      actions={editing ? null : <>
        <button type="button" className="ghost" onClick={onClose}>Back</button>
        <button type="button" className="primary" onClick={() => setEditing(true)}>Edit</button>
      </>}
    >
      {editing ? (
        <EditForm entry={entry} people={people} onSave={onSave} onDone={() => setEditing(false)} />
      ) : (
        <>
          <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {(bills.length > 0 || onAddBill) && (
            <section aria-label="Bills and screenshots">
              <h3>Bills and screenshots</h3>
              {bills.length > 0 ? (
                <ul className="strip">
                  {bills.map((m) => (
                    <li key={m.id}>
                      <button type="button" className="tile" onClick={() => onShow?.(m)} aria-label={`Open ${m.name}`}>
                        {m.thumb ? <img src={m.thumb} alt="" /> : <span className="tile-ic" aria-hidden="true">PDF</span>}
                        <b>{m.name}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">None yet.</p>}
              {onAddBill && <button type="button" className="ghost" onClick={onAddBill}>Add a bill or screenshot</button>}
            </section>
          )}
        </>
      )}
    </ConfirmDialog>
  )
}

function EditForm({ entry, people, onSave, onDone }: { entry: Entry; people: Person[]; onSave: (r: BoardRecord) => Promise<void>; onDone: () => void }) {
  const got = entry.kind === 'received'
  const [text, setText] = useState(entry.text)
  const [amount, setAmount] = useState(formatRupees(entry.amount ?? 0).replace('₹', ''))
  const [day, setDay] = useState(entry.day)
  const [category, setCategory] = useState<Category>(entry.category ?? 'other')
  const [area, setArea] = useState<Area>(entry.area)
  const [method, setMethod] = useState<Method | ''>(entry.method ?? '')
  const [personId, setPersonId] = useState(entry.personId ?? '')
  const [why, setWhy] = useState(entry.why ?? '')
  const [notes, setNotes] = useState(entry.notes ?? '')
  const [necessary, setNecessary] = useState(entry.necessary === undefined ? '' : entry.necessary ? 'yes' : 'no')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const paise = parseRupees(amount)
    if (!paise) return setError('Enter the amount in rupees, like 250 or 99.50.')
    setBusy(true)
    try {
      await onSave(editMoney(entry, {
        text, amount: paise, day, area, method, personId, why, notes,
        ...(got ? {} : { category, ...(necessary ? { necessary: necessary === 'yes' } : {}) }),
      }, new Date()))
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved. Try again.')
      setBusy(false)
    }
  }
  return (
    <form className="txform" onSubmit={submit} noValidate aria-label="Edit this entry">
      <label className="full">What<input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} /></label>
      <label>Amount (₹)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label>Day<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
      {!got && <label>Category<select value={category} onChange={(e) => setCategory(e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>}
      <label>Area<select value={area} onChange={(e) => setArea(e.target.value as Area)}>{AREA_VIEWS.map((a) => <option key={a} value={a}>{AREA_SHORT[a]}</option>)}</select></label>
      <label>Paid by<select value={method} onChange={(e) => setMethod(e.target.value as Method | '')}><option value="">Not written</option>{METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select></label>
      <label>Person<select value={personId} onChange={(e) => setPersonId(e.target.value)}><option value="">Nobody</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {!got && <label>Needed?<select value={necessary} onChange={(e) => setNecessary(e.target.value)}>{entry.necessary === undefined && <option value="">Not answered</option>}<option value="yes">Yes</option><option value="no">No</option></select></label>}
      <label className="full">Reason<textarea rows={2} maxLength={MAX_WHY} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why was it paid?" /></label>
      <label className="full">Comment<textarea rows={2} maxLength={MAX_TEXT} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything else to remember" /></label>
      {error && <p role="alert" className="error full">{error}</p>}
      <div className="confirm-actions full">
        <button type="button" className="ghost" onClick={onDone}>Cancel</button>
        <button className="primary" disabled={busy}>Save</button>
      </div>
    </form>
  )
}
