// Small single-series charts. One hue (--chart), no legend (one series), a
// readout line that follows hover, focus or tap, and a table view for each.

import { useState, type ReactNode } from 'react'

export interface Bar {
  key: string
  label: string
  value: number
  /** Full words for the readout and the table, e.g. "Dec: ₹1,250". */
  text: string
  /** Over the bar, when the words are too long for it. */
  short?: string
}

function TableView({ head, rows }: { head: [string, string]; rows: [string, string][] }) {
  return (
    <details className="chart-table">
      <summary>Table</summary>
      <table className="money-table">
        <thead><tr><th scope="col">{head[0]}</th><th scope="col">{head[1]}</th></tr></thead>
        <tbody>{rows.map(([a, b], i) => <tr key={i}><td>{a}</td><td>{b}</td></tr>)}</tbody>
      </table>
    </details>
  )
}

export function Chart({ title, readout, children, table }: { title: string; readout: string; children: ReactNode; table: ReactNode }) {
  return (
    <figure className="card chart">
      <figcaption>
        <h2>{title}</h2>
        <p className="readout" aria-live="polite">{readout}</p>
      </figcaption>
      {children}
      {table}
    </figure>
  )
}

/** Vertical bars over time. The tallest and the latest bars carry their value. */
export function BarChart({ title, bars, head }: { title: string; bars: Bar[]; head: [string, string] }) {
  const [active, setActive] = useState(bars.length - 1)
  const max = Math.max(1, ...bars.map((b) => b.value))
  const top = bars.reduce((best, b, i) => (b.value > bars[best].value ? i : best), 0)
  return (
    <Chart title={title} readout={bars[active]?.text ?? ''} table={<TableView head={head} rows={bars.map((b) => [b.label, b.text.split(': ')[1] ?? b.text])} />}>
      <div className="bars" role="list">
        {bars.map((b, i) => (
          <div
            key={b.key}
            role="listitem"
            tabIndex={0}
            aria-label={b.text}
            className={i === active ? 'bar-slot active' : 'bar-slot'}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onClick={() => setActive(i)}
          >
            <span className="bar-value">{(i === top || i === bars.length - 1) && b.value > 0 ? (b.short ?? b.text.split(': ')[1]) : ''}</span>
            <span className="bar-col" style={{ height: `${(b.value / max) * 100}%` }} />
            {/* On narrow screens many bars keep every second label, counted back from the latest. */}
            <span className={bars.length > 6 && (bars.length - 1 - i) % 2 === 1 ? 'bar-label thin' : 'bar-label'}>{b.label}</span>
          </div>
        ))}
      </div>
    </Chart>
  )
}

export interface Row {
  key: string
  label: string
  value: number
  /** A reference point on the same scale (a limit, or where progress should be). */
  mark?: number
  markName?: string
  text: string
  /** Shown in words beside the row, e.g. "Over by ₹90". */
  flag?: string
}

/** Horizontal bars with an optional reference mark per row. */
export function RowChart({ title, rows, head, max: fixedMax }: { title: string; rows: Row[]; head: [string, string]; max?: number }) {
  const [active, setActive] = useState(0)
  const max = fixedMax ?? Math.max(1, ...rows.flatMap((r) => [r.value, r.mark ?? 0]))
  return (
    <Chart title={title} readout={rows[active]?.text ?? ''} table={<TableView head={head} rows={rows.map((r) => [r.label, r.text])} />}>
      <ul className="rows">
        {rows.map((r, i) => (
          <li key={r.key} tabIndex={0} aria-label={r.text} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}>
            <span className="row-label">{r.label}</span>
            <span className="row-track">
              <span className="row-fill" style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} />
              {r.mark !== undefined && <span className="row-mark" title={r.markName} style={{ left: `${Math.min(100, (r.mark / max) * 100)}%` }} />}
            </span>
            <span className={r.flag ? 'row-flag over' : 'row-flag'}>{r.flag ?? ''}</span>
          </li>
        ))}
      </ul>
    </Chart>
  )
}

/** A line over time with a crosshair readout. First and last values are named. */
export function LineChart({ title, points, head }: { title: string; points: { key: string; label: string; value: number; text: string }[]; head: [string, string] }) {
  const [active, setActive] = useState(points.length - 1)
  if (points.length < 2)
    return (
      <Chart title={title} readout={points[0]?.text ?? 'Not enough data yet.'} table={null}>
        <p className="muted">Log at least two days to see a line.</p>
      </Chart>
    )
  const vals = points.map((p) => p.value)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const pad = Math.max(0.5, (hi - lo) * 0.15)
  const y = (v: number) => 100 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100
  const x = (i: number) => (i / (points.length - 1)) * 100
  const pick = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setActive(Math.max(0, Math.min(points.length - 1, Math.round(((clientX - r.left) / r.width) * (points.length - 1)))))
  }
  return (
    <Chart title={title} readout={points[active].text} table={<TableView head={head} rows={points.map((p) => [p.label, p.text.split(': ')[1] ?? p.text])} />}>
      <div
        className="line"
        role="img"
        aria-label={`${points[0].text}; ${points[points.length - 1].text}`}
        onMouseMove={(e) => pick(e.clientX, e.currentTarget)}
        onClick={(e) => pick(e.clientX, e.currentTarget)}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="crosshair" style={{ left: `${x(active)}%` }} />
        <span className="dot" style={{ left: `${x(active)}%`, top: `${y(points[active].value)}%` }} />
      </div>
      <div className="line-ends">
        <span>{points[0].text}</span>
        <span>{points[points.length - 1].text}</span>
      </div>
    </Chart>
  )
}
