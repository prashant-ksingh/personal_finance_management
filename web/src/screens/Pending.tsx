import { useState, type FormEvent } from 'react'
import { AREA_SHORT, AREA_VIEWS } from '../area'
import { latest, type BoardRecord, type Decision } from '../decisions'
import type { FileMeta } from '../files'
import { closedPending, editPending, isLate, kindOf, leftOf, newPending, openPending, owed, payPending, paymentEntry, pendingTasks, setPending, type Pending as Item, type Side } from '../pending'
import type { Person } from '../people'
import { editMoney, formatRupees, latestVersions, localDay, MAX_TEXT, MAX_WHY, METHOD_LABEL, METHODS, newEntry, parseRupees, type Area, type Entry, type Method } from '../records'
import { useFound } from '../use-found'
import { ConfirmDialog } from './Confirm'

interface Props {
  items: Item[]
  entries: Entry[]
  /** Latest versions, active ones. */
  people: Person[]
  decisions: Decision[]
  /** Uploaded pictures and PDFs; the ones linked here are the proof. */
  files: FileMeta[]
  find?: { card: string; open?: boolean } | null
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
  onTasks: () => void
  onShow: (m: FileMeta) => void
  onAddProof: (pendingId: string) => void
}

const TABS = { all: 'All', mine: 'I owe', theirs: 'Owed to me', promises: 'Promises', tasks: 'Tasks', closed: 'Settled' } as const
type Tab = keyof typeof TABS
const dayWords = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

/** What is still open between him and others, and his personal tasks (owner 2026-12-17, D23). */
export function Pending({ items, entries, people, decisions, files, find = null, now, onSave, onTasks, onShow, onAddProof }: Props) {
  /** Where an item opened from search is listed. */
  const tabFor = () => (closedPending(items).some((p) => p.id === find?.card) ? 'closed' : 'all')
  const [tab, setTab] = useState<Tab>(tabFor)
  const [openId, setOpenId] = useState(find?.open ? find.card : '')
  const [adding, setAdding] = useState(false)
  const [msg, setMsg] = useState('')
  useFound(find, () => { setTab(tabFor()); setOpenId(find?.open ? find.card : '') })
  const open = openPending(items)
  const tasks = pendingTasks(latestVersions(entries))
  const closed = closedPending(items)
  const groups: Record<Tab, Item[]> = {
    all: open,
    mine: open.filter((p) => p.side === 'mine' && p.amount !== undefined),
    theirs: open.filter((p) => p.side === 'theirs' && p.amount !== undefined),
    promises: open.filter((p) => p.amount === undefined),
    tasks: [],
    closed,
  }
  const count = (t: Tab) => groups[t].length + (t === 'all' || t === 'tasks' ? tasks.length : 0)
  const total = owed(items)
  const shown = latest(items).find((p) => p.id === openId)
  const nameOf = (id?: string) => people.find((p) => p.id === id)?.name
  const showTasks = (tab === 'all' || tab === 'tasks') && tasks.length > 0

  return (
    <main className="home">
      <div className="headrow">
        <div><h1>Pending</h1><p className="muted">You owe <b>{formatRupees(total.mine)}</b> · Owed to you <b>{formatRupees(total.theirs)}</b></p></div>
        {!adding && <button className="primary" onClick={() => setAdding(true)}>Add to pending</button>}
      </div>
      {adding && (
        <section className="card" aria-labelledby="new-pending">
          <h2 id="new-pending">Add to pending</h2>
          <PendingForm people={people} decisions={decisions} now={now} onCancel={() => setAdding(false)} onSubmit={async (f) => { await onSave(newPending(f, new Date(), crypto.randomUUID())); setAdding(false); setMsg('Added.') }} />
        </section>
      )}
      <div className="pfil" role="group" aria-label="Show pending">
        {(Object.keys(TABS) as Tab[]).map((t) => <button key={t} className={`chip ${tab === t ? 'primary' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>{TABS[t]} {count(t)}</button>)}
      </div>
      <p className="muted small" role="status" aria-live="polite">{msg}</p>
      <section className="card" aria-label={TABS[tab]}>
        <ul className="wlist">
          {groups[tab].map((p) => (
            <li key={p.id} id={`rec-${p.id}`}>
              <button type="button" className="pendrow" aria-label={`Open ${p.title}`} onClick={() => setOpenId(p.id)}>
                <span className="tt">{p.title}<span className="tmeta">{[nameOf(p.personId), p.paid ? `${formatRupees(p.paid)} of ${formatRupees(p.amount!)} paid` : '', p.status === 'dropped' ? 'Dropped' : ''].filter(Boolean).join(' · ')}</span></span>
                {p.amount !== undefined && <b>{formatRupees(p.status === 'open' ? leftOf(p) : p.amount)}</b>}
                <span className="tag">{kindOf(p)}</span>
                <span className={isLate(p, now) ? 'error' : 'muted'}>{isLate(p, now) ? `Late: ${dayWords(p.due!)}` : p.due ? `Due ${dayWords(p.due)}` : 'No date'}</span>
              </button>
            </li>
          ))}
          {showTasks && tasks.map((e) => (
            <li key={e.id}>
              <button type="button" className="pendrow" aria-label={`Open the task ${e.text}`} onClick={onTasks}>
                <span className="tt">{e.text}{e.blockedReason && <span className="tmeta">Blocked: {e.blockedReason}</span>}</span>
                <span className="tag">Task</span>
                <span className={e.due && e.due < localDay(now) ? 'error' : 'muted'}>{e.due ? `${e.due < localDay(now) ? 'Late:' : 'Due'} ${dayWords(e.due)}` : 'No date'}</span>
              </button>
            </li>
          ))}
          {count(tab) === 0 && <li className="muted">{tab === 'closed' ? 'Nothing settled yet.' : 'Nothing pending here.'}</li>}
        </ul>
      </section>
      {shown && (
        <PendingDetail
          key={shown.id}
          p={shown}
          person={nameOf(shown.personId)}
          people={people}
          decisions={decisions}
          files={files.filter((f) => f.pendingId === shown.id)}
          now={now}
          onSave={onSave}
          onShow={onShow}
          onAddProof={() => { setOpenId(''); onAddProof(shown.id) }}
          onClose={() => setOpenId('')}
        />
      )}
    </main>
  )
}

function PendingDetail({ p, person, people, decisions, files, now, onSave, onShow, onAddProof, onClose }: {
  p: Item
  person?: string
  people: Person[]
  decisions: Decision[]
  files: FileMeta[]
  now: Date
  onSave: Props['onSave']
  onShow: Props['onShow']
  onAddProof: () => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<'facts' | 'edit' | 'pay' | 'drop'>('facts')
  const [error, setError] = useState('')
  const decision = latest(decisions).find((d) => d.id === p.decisionId)
  const isMoney = p.amount !== undefined
  const rows: [string, string][] = [
    ['Kind', kindOf(p)],
    ...(isMoney ? ([['Amount', formatRupees(p.amount!)], ['Paid so far', formatRupees(p.paid ?? 0)], ['Left', formatRupees(leftOf(p))]] as [string, string][]) : []),
    ['Person', person ?? 'Nobody'],
    [isMoney ? 'Given on' : 'Promised on', dayWords(p.day)],
    ['Due', p.due ? `${dayWords(p.due)}${isLate(p, now) ? ', passed' : ''}` : 'No date'],
    ...(isMoney ? ([['Paid by', p.method ? METHOD_LABEL[p.method] : 'Not written']] as [string, string][]) : []),
    ['Reason', p.why ?? 'Not written'],
    ['Decision', decision?.title ?? 'None'],
    ['Notes', p.notes ?? 'None'],
    ['Area', AREA_SHORT[p.area]],
    ...(p.status === 'open' ? [] : ([['Status', p.status === 'done' ? 'Settled' : 'Dropped']] as [string, string][])),
  ]
  async function run(make: () => Item) {
    try {
      await onSave(make())
      setError('')
      setMode('facts')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It was not saved.')
    }
  }
  return (
    <ConfirmDialog
      open
      title={p.title}
      onClose={onClose}
      actions={mode !== 'facts' ? null : (
        <>
          <button type="button" className="ghost" onClick={onClose}>Back</button>
          <button type="button" className="ghost" onClick={() => setMode('edit')}>Edit</button>
          {p.status !== 'open' && <button type="button" className="ghost" onClick={() => run(() => setPending(p, 'open', new Date()))}>Open again</button>}
          {p.status === 'open' && <button type="button" className="ghost" onClick={() => setMode('drop')}>{isMoney ? 'Write it off' : 'Drop it'}</button>}
          {p.status === 'open' && (isMoney
            ? <button type="button" className="primary" onClick={() => setMode('pay')}>Record a payment</button>
            : <button type="button" className="primary" onClick={() => run(() => setPending(p, 'done', new Date()))}>{p.side === 'mine' ? 'I did it' : 'They did it'}</button>)}
        </>
      )}
    >
      {mode === 'edit' && <PendingForm item={p} people={people} decisions={decisions} now={now} onCancel={() => setMode('facts')} onSubmit={async (f) => { await onSave(editPending(p, f, new Date())); setMode('facts') }} />}
      {mode === 'pay' && <PayForm p={p} onSave={onSave} onDone={() => setMode('facts')} />}
      {mode === 'drop' && (
        <div className="stack">
          <p>{isMoney ? `Write off ${formatRupees(leftOf(p))}? It moves to Settled as dropped, and can be opened again.` : 'Drop this promise? It moves to Settled as dropped, and can be opened again.'}</p>
          <div className="confirm-actions">
            <button type="button" className="ghost" onClick={() => setMode('facts')}>Cancel</button>
            <button type="button" className="primary" onClick={() => run(() => setPending(p, 'dropped', new Date()))}>{isMoney ? 'Write it off' : 'Drop it'}</button>
          </div>
        </div>
      )}
      {mode === 'facts' && (
        <>
          <dl className="facts pendfacts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <section aria-label="Proof">
            <h3>Proof: screenshots, chats, bills</h3>
            {files.length ? (
              <ul className="strip">
                {files.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="tile" onClick={() => onShow(m)} aria-label={`Open ${m.name}`}>
                      {m.thumb ? <img src={m.thumb} alt="" /> : <span className="tile-ic" aria-hidden="true">PDF</span>}
                      <b>{m.name}</b>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">None yet.</p>}
            <button type="button" className="ghost" onClick={onAddProof}>Add proof</button>
          </section>
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </ConfirmDialog>
  )
}

/** A part or all of it; the same money also goes into Finance, so nothing is typed twice. */
function PayForm({ p, onSave, onDone }: { p: Item; onSave: Props['onSave']; onDone: () => void }) {
  const [amount, setAmount] = useState(formatRupees(leftOf(p)).replace('₹', ''))
  const [method, setMethod] = useState<Method | ''>('')
  const [finance, setFinance] = useState(true)
  /** The payment is saved, its Finance entry is not: Save tries only that again. */
  const [rest, setRest] = useState<Entry | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const can = p.side === 'mine' || !!p.personId

  async function submit(e: FormEvent) {
    e.preventDefault()
    const paise = parseRupees(amount)
    if (!paise) return setError('Write the amount in rupees.')
    setBusy(true)
    let left = rest
    try {
      if (left) {
        await onSave(left)
        return onDone()
      }
      const now = new Date()
      const next = payPending(p, paise, now)
      const made = finance ? paymentEntry(p, paise, method || undefined) : null
      let entry: Entry | null = null
      if (made) {
        const { why, method: how, ...fields } = made
        entry = { ...editMoney(newEntry(fields, now, crypto.randomUUID()), { why, method: how }, now), version: 1 }
      }
      await onSave(next)
      left = entry
      if (entry) await onSave(entry)
      onDone()
    } catch (x) {
      setRest(left)
      setError(left ? 'The payment is saved, but not in Finance yet. Press Save payment to try that again.' : x instanceof Error ? x.message : 'It was not saved.')
      setBusy(false)
    }
  }
  return (
    <form className="txform" onSubmit={submit} noValidate aria-label="Record a payment">
      <label>Amount (₹)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label>Paid by<select value={method} onChange={(e) => setMethod(e.target.value as Method | '')}><option value="">Not written</option>{METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select></label>
      {can
        ? <label className="full checkline"><input type="checkbox" checked={finance} onChange={(e) => setFinance(e.target.checked)} /> Also write it in Finance</label>
        : <p className="muted full">Name the person (Edit) to also write it in Finance.</p>}
      {error && <p role="alert" className="error full">{error}</p>}
      <div className="confirm-actions full">
        <button type="button" className="ghost" onClick={onDone}>Cancel</button>
        <button className="primary" disabled={busy}>Save payment</button>
      </div>
    </form>
  )
}

function PendingForm({ item, people, decisions, now, onSubmit, onCancel }: { item?: Item; people: Person[]; decisions: Decision[]; now: Date; onSubmit: (f: Parameters<typeof newPending>[0]) => Promise<void>; onCancel: () => void }) {
  const [side, setSide] = useState<Side>(item?.side ?? 'theirs')
  const [what, setWhat] = useState<'money' | 'promise'>(item && item.amount === undefined ? 'promise' : 'money')
  const [title, setTitle] = useState(item?.title ?? '')
  const [amount, setAmount] = useState(item?.amount ? formatRupees(item.amount).replace('₹', '') : '')
  const [personId, setPersonId] = useState(item?.personId ?? '')
  const [day, setDay] = useState(item?.day ?? localDay(now))
  const [due, setDue] = useState(item?.due ?? '')
  const [method, setMethod] = useState<Method | ''>(item?.method ?? '')
  const [why, setWhy] = useState(item?.why ?? '')
  const [decisionId, setDecisionId] = useState(item?.decisionId ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [area, setArea] = useState<Area>(item?.area ?? 'personal')
  const [error, setError] = useState('')
  const isMoney = what === 'money'

  async function submit(e: FormEvent) {
    e.preventDefault()
    const paise = isMoney ? parseRupees(amount) : undefined
    if (isMoney && !paise) return setError('Write the amount in rupees.')
    try {
      await onSubmit({ side, title, amount: paise ?? undefined, personId: personId || undefined, day, due: due || undefined, method: (isMoney && method) || undefined, why, decisionId: decisionId || undefined, notes, area })
    } catch (x) {
      setError(x instanceof Error ? x.message : 'It was not saved.')
    }
  }
  return (
    <form className="txform" onSubmit={submit} noValidate aria-label={item ? 'Edit this' : 'New pending item'}>
      <label>What is it?<select value={what} disabled={!!item?.paid} onChange={(e) => setWhat(e.target.value as 'money' | 'promise')}><option value="money">Money</option><option value="promise">A promise</option></select></label>
      <label>Whose turn?<select value={side} onChange={(e) => setSide(e.target.value as Side)}><option value="theirs">{isMoney ? 'Owed to me' : 'Promised to me'}</option><option value="mine">{isMoney ? 'I owe' : 'I promised'}</option></select></label>
      <label className="full">In short<input value={title} maxLength={200} spellCheck onChange={(e) => setTitle(e.target.value)} /></label>
      {isMoney && <label>Amount (₹)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>}
      <label>Person<select value={personId} onChange={(e) => setPersonId(e.target.value)}><option value="">Nobody</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>{isMoney ? 'Given on' : 'Promised on'}<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
      <label>Due (optional)<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      {isMoney && <label>Paid by<select value={method} onChange={(e) => setMethod(e.target.value as Method | '')}><option value="">Not written</option>{METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select></label>}
      <label>Area<select value={area} onChange={(e) => setArea(e.target.value as Area)}>{AREA_VIEWS.map((a) => <option key={a} value={a}>{AREA_SHORT[a]}</option>)}</select></label>
      <label className="full">Reason<textarea rows={2} value={why} maxLength={MAX_WHY} spellCheck onChange={(e) => setWhy(e.target.value)} /></label>
      <label className="full">Linked decision (optional)<select value={decisionId} onChange={(e) => setDecisionId(e.target.value)}><option value="">None</option>{latest(decisions).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
      <label className="full">Notes (optional)<textarea rows={2} value={notes} maxLength={MAX_TEXT} spellCheck onChange={(e) => setNotes(e.target.value)} /></label>
      {error && <p role="alert" className="error full">{error}</p>}
      <div className="confirm-actions full">
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button className="primary">Save</button>
      </div>
    </form>
  )
}
