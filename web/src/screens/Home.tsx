import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import {
  AREA_LABEL,
  AREAS,
  CATEGORIES,
  CATEGORY_LABEL,
  columns,
  formatRupees,
  KIND_LABEL,
  KINDS,
  localDay,
  MAX_TEXT,
  moneyLeft,
  parseRupees,
  scheduleFor,
  type Area,
  type Category,
  type Entry,
  type Kind,
  type NewEntry,
} from '../records'
import { overLimits, type Limit } from '../finance'
import { SecurityCard, type SecurityAction } from './Security'

interface Props {
  entries: Entry[]
  limits: Limit[]
  /** Today's evening review is due or open. */
  reviewDue?: boolean
  onReview?: () => void
  now: Date
  onAdd: (e: NewEntry) => Promise<void>
  onSecurity: (action: SecurityAction, current: string, next: string) => Promise<void>
}

export function Home({ entries, limits, reviewDue = false, onReview, now, onAdd, onSecurity }: Props) {
  const day = localDay(now)
  const schedule = scheduleFor(entries, day)
  const money = moneyLeft(entries, day.slice(0, 7))
  const byArea = columns(entries, day)

  return (
    <main className="home">
      {reviewDue && (
        <div className="card notice review-due" role="status">
          <p><strong>The evening review is due.</strong> About ten minutes: today, spending, decisions, tomorrow's plan.</p>
          {onReview && <button className="primary" onClick={onReview}>Go to the evening review</button>}
        </div>
      )}
        <section className="summary">
          <article className="card" aria-labelledby="today-title">
            <h2 id="today-title">Today</h2>
            {schedule.length ? (
              <ol className="schedule">
                {schedule.map((e) => (
                  <li key={e.id}>
                    <time>{e.time}</time>
                    <span className="text">{e.text}</span>
                    <span className="tag">{AREA_LABEL[e.area]}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">Nothing scheduled today.</p>
            )}
          </article>

          <article className="card money" aria-labelledby="money-title">
            <h2 id="money-title">Money left this month</h2>
            <Money money={money} onSetBudget={(amount) => onAdd({ area: 'personal', kind: 'budget', text: 'Monthly budget', amount })} />
          </article>
        </section>

        <Composer onAdd={onAdd} check={(s) => overLimits(entries, limits, day.slice(0, 7), s)} />

        <section className="columns" aria-label="Today by area">
          {AREAS.map((a) => (
            <article key={a} className="card column" aria-labelledby={`col-${a}`}>
              <h2 id={`col-${a}`}>{AREA_LABEL[a]}</h2>
              {byArea[a].length ? (
                <ul className="entries">
                  {byArea[a].map((e) => (
                    <li key={e.id}>
                      <span className="kind">{KIND_LABEL[e.kind]}</span>
                      {e.time && <time>{e.time}</time>}
                      <span className="text">{e.text}</span>
                      {e.amount !== undefined && <span className="amount">{formatRupees(e.amount)}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Nothing yet today.</p>
              )}
            </article>
          ))}
        </section>

        <SecurityCard onChange={onSecurity} />
    </main>
  )
}

function Money({ money, onSetBudget }: { money: ReturnType<typeof moneyLeft>; onSetBudget: (paise: number) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const paise = parseRupees(value)
    if (paise === null || paise === 0) return setError('Enter the month’s budget in rupees, like 20000.')
    setError('')
    await onSetBudget(paise)
    setValue('')
    setEditing(false)
  }

  if (money.left !== null && money.budget !== null && !editing) {
    return (
      <>
        <p className={money.left < 0 ? 'big danger' : 'big'}>{formatRupees(money.left)}</p>
        <p className="muted">Spent {formatRupees(money.spent)} of {formatRupees(money.budget)}</p>
        <button className="ghost" onClick={() => setEditing(true)}>Change budget</button>
      </>
    )
  }
  return (
    <form className="inline-form" onSubmit={submit} noValidate>
      <label>
        Monthly budget (₹)
        <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="20000" />
      </label>
      <button className="primary">Set budget</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}

/** One input box; area, type, time and amount switch inside it, like choosing a model in a chat box. */
function Composer({ onAdd, check }: { onAdd: (e: NewEntry) => Promise<void>; check: (s: { category: Category; amount: number }) => string[] }) {
  const [area, setArea] = useState<Area>('both')
  const [kind, setKind] = useState<Exclude<Kind, 'budget'>>('note')
  const [text, setText] = useState('')
  const [time, setTime] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [necessary, setNecessary] = useState<'' | 'yes' | 'no'>('')
  const [important, setImportant] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const form = useRef<HTMLFormElement>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return setError('Write something first.')
    if (t.length > MAX_TEXT) return setError(`Keep it under ${MAX_TEXT} characters.`)
    const entry: NewEntry = { area, kind, text: t }
    if (kind === 'schedule') {
      if (!/^\d{2}:\d{2}$/.test(time)) return setError('Pick a time for the schedule item.')
      entry.time = time
    }
    if (kind === 'spend') {
      const paise = parseRupees(amount)
      if (paise === null) return setError('Enter the amount in rupees, like 250 or 99.50.')
      if (!category) return setError('Choose what the money was for.')
      if (!necessary) return setError('Was it necessary? Choose yes or no.')
      entry.amount = paise
      entry.category = category
      entry.necessary = necessary === 'yes'
      if (important) entry.important = true
      // The board pushes back: a spend that breaks a limit needs a reason.
      const broken = check({ category, amount: paise })
      if (broken.length) {
        setWarnings(broken)
        if (!reason.trim()) return setError('')
        entry.overReason = reason.trim()
      }
    }
    setError('')
    try {
      await onAdd(entry)
      setText('')
      setTime('')
      setAmount('')
      setCategory('')
      setNecessary('')
      setImportant(false)
      setWarnings([])
      setReason('')
    } catch {
      setError('It was not saved. Try again.')
    }
  }

  function enterToSave(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      form.current?.requestSubmit()
    }
  }

  return (
    <form ref={form} className="card composer" onSubmit={submit} aria-label="Add to the board" noValidate>
      <label className="visually-hidden" htmlFor="entry-text">What happened, or what is next</label>
      <textarea
        id="entry-text"
        rows={2}
        maxLength={MAX_TEXT}
        placeholder="Type a note, task, plan or spend…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={enterToSave}
      />
      <div className="composer-bar">
        <span className="pill">
          <label htmlFor="entry-area">Area</label>
          <select id="entry-area" value={area} onChange={(e) => setArea(e.target.value as Area)}>
            {AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
          </select>
        </span>
        <span className="pill">
          <label htmlFor="entry-kind">Type</label>
          <select id="entry-kind" value={kind} onChange={(e) => setKind(e.target.value as Exclude<Kind, 'budget'>)}>
            {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </span>
        {kind === 'schedule' && (
          <span className="pill">
            <label htmlFor="entry-time">Time</label>
            <input id="entry-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </span>
        )}
        {kind === 'spend' && (
          <>
            <span className="pill">
              <label htmlFor="entry-amount">Amount (₹)</label>
              <input id="entry-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </span>
            <span className="pill">
              <label htmlFor="entry-category">For</label>
              <select id="entry-category" value={category} onChange={(e) => setCategory(e.target.value as Category | '')}>
                <option value="">Choose…</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </select>
            </span>
            <span className="pill">
              <label htmlFor="entry-necessary">Necessary?</label>
              <select id="entry-necessary" value={necessary} onChange={(e) => setNecessary(e.target.value as '' | 'yes' | 'no')}>
                <option value="">Choose…</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </span>
            <label className="check pill-check">
              <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} />
              <span>Important</span>
            </label>
          </>
        )}
        <button className="primary">Add</button>
      </div>
      {warnings.length > 0 && kind === 'spend' && (
        <div className="pushback" role="alert">
          <p><strong>The board objects.</strong> {warnings.join(' ')}</p>
          <label>
            Why is this spend needed?
            <textarea rows={2} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <p className="muted">It will be recorded with your reason. Press Add again to record it.</p>
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}
