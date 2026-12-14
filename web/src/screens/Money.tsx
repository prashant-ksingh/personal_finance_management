import { useState, type FormEvent } from 'react'
import { byCategory, currentLimits, necessity, newLimit, type Limit } from '../finance'
import type { BoardRecord } from '../decisions'
import { CATEGORIES, CATEGORY_LABEL, formatRupees, latestVersions, localDay, moneyLeft, parseRupees, type Category, type Entry } from '../records'

interface Props {
  entries: Entry[]
  limits: Limit[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

export function Money({ entries, limits, now, onSave }: Props) {
  const month = localDay(now).slice(0, 7)
  const money = moneyLeft(entries, month)
  const spent = byCategory(entries, month)
  const limit = currentLimits(limits)
  const need = necessity(entries, month)
  const spends = latestVersions(entries)
    .filter((e) => e.kind === 'spend' && e.day.startsWith(`${month}-`))
    .sort((a, b) => b.created.localeCompare(a.created))
  const monthLabel = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const rows = CATEGORIES.filter((c) => spent[c] !== undefined || limit[c] !== undefined)

  return (
    <main className="home">
      <section className="summary">
        <article className="card money" aria-labelledby="left-title">
          <h2 id="left-title">Money left — {monthLabel}</h2>
          {money.left === null ? (
            <p className="muted">No monthly budget yet. Set it on the Today page.</p>
          ) : (
            <>
              <p className={money.left < 0 ? 'big danger' : 'big'}>{formatRupees(money.left)}</p>
              <p className="muted">Spent {formatRupees(money.spent)} of {formatRupees(money.budget!)}</p>
            </>
          )}
        </article>
        <article className="card" aria-labelledby="need-title">
          <h2 id="need-title">Was it necessary?</h2>
          <div className="split">
            <p>Necessary <strong>{formatRupees(need.necessary)}</strong></p>
            <p>Not necessary <strong className={need.notNecessary ? 'over' : ''}>{formatRupees(need.notNecessary)}</strong></p>
            {need.unanswered > 0 && <p className="muted">Not answered {formatRupees(need.unanswered)}</p>}
          </div>
        </article>
      </section>

      <section className="card stack" aria-labelledby="cat-title">
        <h2 id="cat-title">By category</h2>
        {rows.length ? (
          <div className="table-wrap">
            <table className="money-table">
              <thead>
                <tr><th scope="col">Category</th><th scope="col">Spent</th><th scope="col">Limit</th><th scope="col">Left</th></tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const s = spent[c] ?? 0
                  const l = limit[c]
                  return (
                    <tr key={c}>
                      <td>{CATEGORY_LABEL[c]}</td>
                      <td>{formatRupees(s)}</td>
                      <td>{l === undefined ? '—' : formatRupees(l)}</td>
                      <td className={l !== undefined && s > l ? 'over' : ''}>{l === undefined ? '—' : formatRupees(l - s)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No spending this month.</p>
        )}
        <LimitForm onSave={onSave} />
      </section>

      <section className="card stack" aria-labelledby="spends-title">
        <h2 id="spends-title">Spends this month</h2>
        {spends.length ? (
          <ul className="spends">
            {spends.map((e) => (
              <li key={e.id}>
                <time>{e.day.slice(8)}</time>
                <span className="text">{e.text}</span>
                <span className="tag">{e.category ? CATEGORY_LABEL[e.category] : 'Other'}</span>
                <span className="tag">{e.necessary === true ? 'Necessary' : e.necessary === false ? 'Not necessary' : ''}</span>
                {e.important && <span className="kind">Important</span>}
                <span className="amount">{formatRupees(e.amount ?? 0)}</span>
                {e.overReason && <span className="reason">Over a limit — reason: {e.overReason}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nothing spent yet this month.</p>
        )}
      </section>
    </main>
  )
}

function LimitForm({ onSave }: { onSave: Props['onSave'] }) {
  const [category, setCategory] = useState<Category | ''>('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const paise = parseRupees(amount)
    if (!category) return setError('Choose a category.')
    if (!paise) return setError('Enter the monthly limit in rupees, like 6000.')
    setError('')
    try {
      await onSave(newLimit(category, paise, new Date(), crypto.randomUUID()))
      setAmount('')
      setCategory('')
    } catch {
      setError('It was not saved. Try again.')
    }
  }

  return (
    <form className="inline-form" onSubmit={submit} noValidate aria-label="Set a monthly limit">
      <label>
        Limit for
        <select value={category} onChange={(e) => setCategory(e.target.value as Category | '')}>
          <option value="">Choose…</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </select>
      </label>
      <label>
        Per month (₹)
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="6000" />
      </label>
      <button className="primary">Set limit</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}
