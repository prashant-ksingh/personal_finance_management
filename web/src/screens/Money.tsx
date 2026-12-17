import { AREA_SHORT } from '../area'
import { useEffect, useState, type FormEvent } from 'react'
import type { Person } from '../people'
import { useFound } from '../use-found'
import { moneyIn, nowWords, periodOf, spendBars } from '../periods'
import { shortDay, spendsBehind } from '../what'
import { BarChart } from './Charts'
import { FlowCard } from './Flow'
import { MoneyDetail } from './MoneyDetail'
import { currentLimits, newLimit, type Limit } from '../finance'
import type { BoardRecord } from '../decisions'
import { checkLines, markHandled, parseStatement, type FileMeta, type StatementLine } from '../files'
import { megabytes } from '../images'
import { CATEGORIES, CATEGORY_LABEL, formatRupees, latestVersions, localDay, moneyLeft, newEntry, parseRupees, type Category, type Entry } from '../records'

interface Props {
  entries: Entry[]
  limits: Limit[]
  /** The newest version of each person, to name who money went to or came from. */
  people?: Person[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
  bills?: FileMeta[]
  statements?: FileMeta[]
  /** Opens the upload screen; for a bill, optionally linked to one spend. */
  onUpload?: (mode: 'bill' | 'statement', spendId?: string) => void
  onShow?: (m: FileMeta) => void
  load?: (m: FileMeta) => Promise<Uint8Array>
  /** An entry opened from somewhere else. */
  find?: { tab: string; card: string; open?: boolean } | null
}

export function Money({ entries, limits, people = [], now, onSave, bills = [], statements = [], onUpload, onShow, load, find = null }: Props) {
  const month = localDay(now).slice(0, 7)
  const money = moneyLeft(entries, month)
  const today = localDay(now)
  const [period, setPeriod] = useState(() => periodOf('month', today))
  const { spends, got, spent, need } = moneyIn(entries, period)
  const running = nowWords(period, today)
  /** After a title: "this month", or which one it is. */
  const when = running ?? `· ${period.label}`
  // The limits are for a month, as they stand now.
  const limited = period.span === 'month' && running !== null
  const limit = limited ? currentLimits(limits) : {}
  const dayOf = (e: Entry) => (period.span === 'year' ? shortDay(e.day) : e.day.slice(8))
  const asked = () => (find?.open && find.tab === 'money' ? find.card : null)
  const [openId, setOpenId] = useState<string | null>(asked)
  useFound(find, () => setOpenId(asked()))
  const [category, setCategory] = useState<Category | null>(null)
  const shown = openId === null ? undefined : latestVersions(entries).find((e) => e.id === openId)
  const nameOf = (e: Entry) => people.find((p) => p.id === e.personId)?.name
  /** The last day something was spent on it: the chart opens there. */
  const lastSpent = (c: Category) => spendBars(entries, period, today, c).filter((b) => b.value).at(-1)?.key
  const monthLabel = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const rows = CATEGORIES.filter((c) => spent[c] !== undefined || limit[c] !== undefined)
  const allSpends = latestVersions(entries).filter((e) => e.kind === 'spend')
  const billFor = new Map(bills.filter((b) => b.spendId).map((b) => [b.spendId!, b]))
  const monthBills = bills.filter((b) => b.day.startsWith(`${month}-`))

  return (
    <main className="home">
      <FlowCard entries={entries} now={now} at={period} onAt={(p) => { setCategory(null); setPeriod(p) }} />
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
          {period.span === 'month' && running ? null : <p className="muted">{running ? `${running[0].toUpperCase()}${running.slice(1)}` : period.label}</p>}
          <div className="split">
            <p>Necessary <strong>{formatRupees(need.necessary)}</strong></p>
            <p>Not necessary <strong className={need.notNecessary ? 'over' : ''}>{formatRupees(need.notNecessary)}</strong></p>
            {need.unanswered > 0 && <p className="muted">Not answered {formatRupees(need.unanswered)}</p>}
          </div>
        </article>
      </section>

      {spends.length > 0 && period.span !== 'day' && <BarChart key={period.span + period.from} title={period.span === 'year' ? 'Spending by month' : 'Spending by day'} head={[period.span === 'year' ? 'Month' : 'Day', 'Spent']} bars={spendBars(entries, period, today)} what={(d) => spendsBehind(entries, d)} onOpen={setOpenId} />}

      <section className="card stack" aria-labelledby="cat-title">
        <h2 id="cat-title">By category{limited ? '' : ` ${when}`}</h2>
        {rows.length ? (
          <div className="table-wrap">
            <table className="money-table">
              <thead>
                <tr><th scope="col">Category</th><th scope="col">Spent</th>{limited && <><th scope="col">Limit</th><th scope="col">Left</th></>}</tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const s = spent[c] ?? 0
                  const l = limit[c]
                  return (
                    <tr key={c}>
                      <td><button type="button" className="linkname" aria-label={`See every spend on ${CATEGORY_LABEL[c]}`} onClick={() => setCategory(c)}>{CATEGORY_LABEL[c]}</button></td>
                      <td>{formatRupees(s)}<span className="cellbar" aria-hidden="true"><i style={{ width: `${(s * 100) / Math.max(1, ...Object.values(spent))}%` }} /></span></td>
                      {limited && <td>{l === undefined ? '—' : formatRupees(l)}</td>}
                      {limited && <td className={l !== undefined && s > l ? 'over' : ''}>{l === undefined ? '—' : formatRupees(l - s)}</td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">{running ? `No spending ${running}.` : 'No spending in this time.'}</p>
        )}
        <LimitForm onSave={onSave} />
      </section>

      {onUpload && (
        <section className="summary">
          <article className="card billcard" aria-labelledby="bills-title">
            <div className="row">
              <div>
                <p className="kicker">{`${monthBills.length} this month`}</p>
                <h2 id="bills-title">Bills</h2>
              </div>
              <button className="primary" onClick={() => onUpload('bill')}>Upload bills</button>
            </div>
            {bills.length ? (
              <ul className="strip" aria-label="Latest bills">
                {bills.slice(0, 6).map((m) => (
                  <li key={m.id}>
                    <button className="tile" onClick={() => onShow?.(m)} aria-label={`Open ${m.name}`}>
                      {m.thumb ? <img src={m.thumb} alt="" /> : <span className="tile-ic" aria-hidden="true">PDF</span>}
                      <b>{m.name}</b>
                      <small>{`${m.day.slice(8)}/${m.day.slice(5, 7)} · ${megabytes(m.size)}`}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No bills yet. Photograph one, or upload from this device.</p>
            )}
          </article>
          <article className="card" aria-labelledby="stmt-title">
            <div className="row">
              <div>
                <p className="kicker">Read on this device</p>
                <h2 id="stmt-title">Bank statements</h2>
              </div>
              <button className="ghost" onClick={() => onUpload('statement')}>Upload statement</button>
            </div>
            {statements.length ? (
              <ul className="stmts">
                {statements.slice(0, 5).map((m) => (
                  <StatementRow key={m.id} meta={m} spends={allSpends} now={now} onSave={onSave} onShow={onShow} load={load} />
                ))}
              </ul>
            ) : (
              <p className="muted">No statements yet. Export one from the bank as CSV and upload it here.</p>
            )}
          </article>
        </section>
      )}

      <section className="card stack" aria-labelledby="spends-title">
        <h2 id="spends-title">Spends {when}</h2>
        {spends.length ? (
          <ul className="spends table">
            <li className="spend-head" aria-hidden="true"><span>Day</span><span>What</span><span>Category</span><span>Necessary?</span><span>Amount</span></li>
            {spends.map((e) => (
              <li key={e.id} id={`rec-${e.id}`}>
                <time>{dayOf(e)}</time>
                <button type="button" className="text open-row" onClick={() => setOpenId(e.id)} aria-label={`Open ${e.text}`}>{e.text}<small className="muted"> · {[AREA_SHORT[e.area], nameOf(e), e.notes].filter(Boolean).join(' · ')}</small></button>
                <span className="tag cat">{e.category ? CATEGORY_LABEL[e.category] : 'Other'}</span>
                <span className="tag need">{e.necessary === true ? 'Necessary' : e.necessary === false ? 'Not necessary' : ''}</span>
                {e.important && <span className="kind">Important</span>}
                <span className="amount">{formatRupees(e.amount ?? 0)}</span>
                {onUpload && (billFor.get(e.id) ? (
                  <button className="thumb" onClick={() => onShow?.(billFor.get(e.id)!)} aria-label={`See the bill for ${e.text}`}>
                    {billFor.get(e.id)!.thumb ? <img src={billFor.get(e.id)!.thumb} alt="" /> : '📄'}
                  </button>
                ) : (
                  <button className="addbill" onClick={() => onUpload('bill', e.id)} aria-label={`Add a bill for ${e.text}`} title="Add a bill photo">📎</button>
                ))}
                {e.overReason && <span className="reason">Over a limit — reason: {e.overReason}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{running ? `Nothing spent yet ${running}.` : 'Nothing spent in this time.'}</p>
        )}
      </section>

      {got.length > 0 && (
        <section className="card stack" aria-labelledby="got-title">
          <h2 id="got-title">Money got {when}</h2>
          <ul className="spends">
            {got.map((e) => (
              <li key={e.id} id={`rec-${e.id}`}>
                <time>{dayOf(e)}</time>
                <button type="button" className="text open-row" onClick={() => setOpenId(e.id)} aria-label={`Open ${e.text || 'money got'}`}>{e.text || 'Money got'}<small className="muted"> · {[AREA_SHORT[e.area], nameOf(e), e.notes].filter(Boolean).join(' · ')}</small></button>
                <span className="amount">+{formatRupees(e.amount ?? 0)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {category && (
        <BarChart title={`${CATEGORY_LABEL[category]}${running ? `, ${running}` : ` ${when}`}`} head={[period.span === 'year' ? 'Month' : 'Day', 'Spent']} bars={spendBars(entries, period, today, category)} start={lastSpent(category)} what={(d) => spendsBehind(entries, d, category)}
          all={spendsBehind(entries, period, category)} onOpen={setOpenId} onClose={() => setCategory(null)} />
      )}
      {shown && (
        <MoneyDetail
          key={shown.id}
          entry={shown}
          people={people}
          bills={bills.filter((b) => b.spendId === shown.id)}
          onSave={onSave}
          onClose={() => setOpenId(null)}
          onShow={onShow && ((m) => { setOpenId(null); onShow(m) })}
          onAddBill={onUpload && shown.kind === 'spend' ? () => { setOpenId(null); onUpload('bill', shown.id) } : undefined}
        />
      )}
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

/** One statement: how much of it is already written down, and the lines still to check. */
function StatementRow({ meta, spends, now, onSave, onShow, load }: { meta: FileMeta; spends: Entry[]; now: Date; onSave: Props['onSave']; onShow?: (m: FileMeta) => void; load?: (m: FileMeta) => Promise<Uint8Array> }) {
  const [open, setOpen] = useState(false)
  const [lines, setLines] = useState<StatementLine[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const readable = !!meta.statement

  useEffect(() => {
    if (!open || !load || lines) return
    let gone = false
    load(meta)
      .then((bytes) => {
        if (gone) return
        const r = parseStatement(new TextDecoder().decode(bytes))
        if (r.ok) setLines(r.lines)
        else setError(r.why)
      })
      .catch((err: unknown) => !gone && setError(err instanceof Error ? err.message : 'It could not be opened.'))
    return () => {
      gone = true
    }
  }, [open, load, meta, lines])

  const check = lines ? checkLines(lines, spends, meta.statement?.handled ?? []) : null
  const left = check ? check.toCheck.length : null

  async function deal(l: StatementLine, asSpend: boolean) {
    setBusy(l.key)
    setError('')
    try {
      if (asSpend) await onSave(newEntry({ area: 'personal', kind: 'spend', text: l.text, amount: l.amount, day: l.day, category: 'other' }, new Date(), crypto.randomUUID()))
      await onSave(markHandled(meta, l.key, now))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It could not be saved.')
    } finally {
      setBusy('')
    }
  }

  return (
    <li>
      <div className="row">
        <span className="stmt-t">
          <b>{meta.account || meta.name}</b>
          <span className="muted small">
            {readable ? `${meta.statement!.lines} money-out lines${left === null ? '' : ` · ${left} to check`}` : 'Kept locked; only CSV statements are read for now'}
          </span>
        </span>
        <span className="row start">
          {onShow && <button className="ghost" onClick={() => onShow(meta)} aria-label={`Open ${meta.name}`}>Open</button>}
          {readable && load && (
            <button className="ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? 'Hide lines' : 'Check lines'}
            </button>
          )}
        </span>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {open && check && (
        check.toCheck.length ? (
          <ul className="check-lines" aria-label={`Lines to check in ${meta.account || meta.name}`}>
            {check.toCheck.slice(0, 50).map((l) => (
              <li key={l.key}>
                <span className="stmt-t">
                  <b>{l.text}</b>
                  <span className="muted small">{`${l.day.slice(8)}/${l.day.slice(5, 7)} · ${formatRupees(l.amount)}`}</span>
                </span>
                <span className="row start">
                  <button className="primary" disabled={!!busy} onClick={() => void deal(l, true)} aria-label={`Add ${l.text} as a spend`}>Add as spend</button>
                  <button className="ghost" disabled={!!busy} onClick={() => void deal(l, false)} aria-label={`${l.text} is not a spend`}>Not a spend</button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">{`Every line is dealt with: ${check.matched} already spends, ${check.handled} checked.`}</p>
        )
      )}
    </li>
  )
}
