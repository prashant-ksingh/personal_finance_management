import { useState } from 'react'
import { everyPeriod, flowIn, leftWords, periodOf, recent, respan, SPAN_LABEL, SPANS, stepPeriod, tick, type Period } from '../periods'
import { formatRupees, localDay, type Entry } from '../records'

interface Props {
  entries: Entry[]
  now: Date
  /** The chosen period, when the page around it follows; its own otherwise. */
  at?: Period
  onAt?: (p: Period) => void
  /** Today's card: a way to Finance in place of the list of every period. */
  onMore?: () => void
}

/** Income against expense, for any day, week, month or year (D35). */
export function FlowCard({ entries, now, at, onAt, onMore }: Props) {
  const today = localDay(now)
  const [own, setOwn] = useState(() => periodOf('month', today))
  const p = at ?? own
  const go = onAt ?? setOwn
  const flow = flowIn(entries, p)
  const columns = recent(p, today).map((c) => ({ c, f: flowIn(entries, c) }))
  const most = Math.max(1, ...columns.flatMap(({ f }) => [f.income, f.spent]))
  const every = onMore ? [] : everyPeriod(entries, p.span)

  return (
    <article className="card flow" aria-labelledby="flow-title">
      <div className="row">
        <h2 id="flow-title">Income and expense</h2>
        {onMore && <button type="button" className="ghost" onClick={onMore}>Open Finance</button>}
      </div>
      <div className="flow-pick">
        <div className="chips" role="group" aria-label="Length of time">
          {SPANS.map((s) => <button key={s} type="button" className={s === p.span ? 'chip primary' : 'chip'} aria-pressed={s === p.span} onClick={() => go(respan(p, s, today))}>{SPAN_LABEL[s]}</button>)}
        </div>
        <div className="flow-step">
          <button type="button" className="ghost" aria-label={`The ${p.span} before`} onClick={() => go(stepPeriod(p, -1))}>‹</button>
          <strong aria-live="polite">{p.label}</strong>
          <button type="button" className="ghost" aria-label={`The ${p.span} after`} disabled={p.to >= today} onClick={() => go(stepPeriod(p, 1))}>›</button>
        </div>
        <label className="flow-date">Go to a date<input type="date" max={today} value={p.from} onChange={(e) => { if (e.target.value && e.target.value <= today) go(periodOf(p.span, e.target.value)) }} /></label>
      </div>
      <dl className="flow-sums">
        <div><dt><i className="sw income" aria-hidden="true" />Income</dt><dd>{formatRupees(flow.income)}</dd></div>
        <div><dt><i className="sw spent" aria-hidden="true" />Expense</dt><dd>{formatRupees(flow.spent)}</dd></div>
      </dl>
      <p className="flow-left">{flow.income || flow.spent ? leftWords(flow) : 'No money written down here.'}{flow.spent > 0 && !flow.income && <span className="muted"> Write income down with “Got money”.</span>}</p>
      <div className="pairs" role="group" aria-label={`Pick a ${p.span}`}>
        {columns.map(({ c, f }) => {
          const words = `${c.label}: income ${formatRupees(f.income)}, expense ${formatRupees(f.spent)}`
          return (
            <button key={c.from} type="button" className="pair" aria-pressed={c.from === p.from} aria-label={words} title={words} onClick={() => go(c)}>
              <span className="pair-bars" aria-hidden="true">
                <i className="income" style={{ height: `${(f.income / most) * 100}%` }} />
                <i className="spent" style={{ height: `${(f.spent / most) * 100}%` }} />
              </span>
              <span className="pair-label">{tick(c)}</span>
            </button>
          )
        })}
      </div>
      {every.length > 0 && (
        <details>
          <summary>{`Every ${p.span} (${every.length})`}</summary>
          <div className="table-wrap">
            <table className="money-table">
              <thead><tr><th scope="col">{SPAN_LABEL[p.span]}</th><th scope="col">Income</th><th scope="col">Expense</th><th scope="col">Left over</th></tr></thead>
              <tbody>
                {every.slice(0, 60).map(({ period, flow: f }) => (
                  <tr key={period.from}>
                    <td><button type="button" className="linkname" aria-label={`Show ${period.label}`} onClick={() => go(period)}>{period.label}</button></td>
                    <td>{formatRupees(f.income)}</td>
                    <td>{formatRupees(f.spent)}</td>
                    <td className={f.income < f.spent ? 'over' : ''}>{formatRupees(f.income - f.spent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {every.length > 60 && <p className="muted">These are the latest 60. Use “Go to a date” for an older one.</p>}
        </details>
      )}
    </article>
  )
}
