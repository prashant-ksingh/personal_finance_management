// Small single-series charts. One hue (--chart), no legend (one series), a
// readout line that follows hover, focus or tap, and a table view for each.

import { useState, type ReactNode } from 'react'
import type { What } from '../what'
import { ConfirmDialog } from './Confirm'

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

/** What a chart needs to be opened: what is behind a bar, and where to go from there (D31). */
export interface Behind {
  /** What happened behind the bar with this key. */
  what?: (key: string) => What[]
  /** Every line of the whole chart, under those of the chosen bar. */
  all?: What[]
  /** The bar chosen at first; the last one otherwise. */
  start?: string
  /** Opens one of those lines. */
  onOpen?: (id: string) => void
  go?: { label: string; onGo: (key: string) => void }
  /** Only the large view, as a dialog: for a tile that draws its own small picture. */
  onClose?: () => void
}

function useBig(behind: Behind) {
  const [big, setBig] = useState(false)
  return { big: big || !!behind.onClose, open: () => setBig(true), close: () => (behind.onClose ? behind.onClose() : setBig(false)) }
}

export function Chart({ title, readout, children, table, behind = {}, at = '', step }: { title: string; readout: string; children: (big: boolean) => ReactNode; table: ReactNode; behind?: Behind; at?: string; step?: { before?: () => void; after?: () => void } }) {
  const { big, open, close } = useBig(behind)
  const what = at && behind.what?.(at)
  const leave = (f: () => void) => { close(); f() }
  const lines = (rows: What[]) => (
    <ul className="wlist">
      {rows.map((w) => {
        const words = <><span className="tt">{w.title}<span className="tmeta">{w.sub}</span></span><b>{w.value}</b></>
        return (
          <li key={w.key}>
            {w.open && behind.onOpen ? <button type="button" className="pendrow" aria-label={`Open ${w.title}`} onClick={() => leave(() => behind.onOpen!(w.open!))}>{words}</button> : <div className="pendrow flat">{words}</div>}
          </li>
        )
      })}
    </ul>
  )
  const dialog = big && (
    <ConfirmDialog open title={title} onClose={close} actions={
      <>
        {behind.go && at && <button type="button" className="primary" onClick={() => leave(() => behind.go!.onGo(at))}>{behind.go.label}</button>}
        <button type="button" className="ghost" onClick={close}>Close</button>
      </>
    }>
      <div className="bigchart">
        <p className="readout" aria-live="polite">{readout}</p>
        {children(true)}
        {step && (
          <div className="confirm-actions">
            <button type="button" className="ghost" disabled={!step.before} onClick={step.before}>‹ Previous</button>
            <button type="button" className="ghost" disabled={!step.after} onClick={step.after}>Next ›</button>
          </div>
        )}
        {what && (
          <section aria-label="What happened">
            <h3>What happened</h3>
            {what.length ? lines(what) : <p className="muted">Nothing written down.</p>}
          </section>
        )}
        {behind.all && (
          <details>
            <summary>Every one ({behind.all.length})</summary>
            {lines(behind.all)}
          </details>
        )}
        {table}
      </div>
    </ConfirmDialog>
  )
  if (behind.onClose) return dialog
  return (
    <figure className="card chart">
      <figcaption>
        <div className="row"><h2>{title}</h2><button type="button" className="ghost no-print" aria-label={`Larger: ${title}`} onClick={open}>Larger</button></div>
        <p className="readout" aria-live="polite">{readout}</p>
      </figcaption>
      {children(false)}
      {table}
      {dialog}
    </figure>
  )
}

/** Moves the chosen bar by one: a finger cannot hit a thin bar. */
const steps = (active: number, n: number, set: (i: number) => void) => ({
  before: active > 0 ? () => set(active - 1) : undefined,
  after: active < n - 1 ? () => set(active + 1) : undefined,
})

/** In the large view only a click or the buttons choose: the mouse crosses the bars on its way to the list. */
const pickers = (big: boolean, pick: () => void) => (big ? { onClick: pick } : { tabIndex: 0, onMouseEnter: pick, onFocus: pick, onClick: pick })

/** Vertical bars over time. The tallest and the latest bars carry their value. */
export function BarChart({ title, bars, head, ...behind }: { title: string; bars: Bar[]; head: [string, string] } & Behind) {
  const first = bars.findIndex((b) => b.key === behind.start)
  const [active, setActive] = useState(first < 0 ? bars.length - 1 : first)
  const max = Math.max(1, ...bars.map((b) => b.value))
  const top = bars.reduce((best, b, i) => (b.value > bars[best].value ? i : best), 0)
  return (
    <Chart title={title} behind={behind} at={bars[active]?.key} step={steps(active, bars.length, setActive)} readout={bars[active]?.text ?? ''} table={<TableView head={head} rows={bars.map((b) => [b.label, b.text.split(': ')[1] ?? b.text])} />}>
      {(big) => <div className={bars.length > 12 ? 'bars many' : 'bars'} role="list">
        {bars.map((b, i) => (
          <div
            key={b.key}
            role="listitem"
            aria-label={b.text}
            className={i === active ? 'bar-slot active' : 'bar-slot'}
            {...pickers(big, () => setActive(i))}
          >
            <span className="bar-value">{bars.length <= 12 && (i === top || i === bars.length - 1) && b.value > 0 ? (b.short ?? b.text.split(': ')[1]) : ''}</span>
            <span className="bar-col" style={{ height: `${(b.value / max) * 100}%` }} />
            {/* On narrow screens many bars keep every second label, counted back from the latest. */}
            <span className={bars.length > 6 && (bars.length - 1 - i) % 2 === 1 ? 'bar-label thin' : 'bar-label'}>{bars.length > 12 && (bars.length - 1 - i) % 5 ? '' : b.label}</span>
          </div>
        ))}
      </div>}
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
export function RowChart({ title, rows, head, max: fixedMax, ...behind }: { title: string; rows: Row[]; head: [string, string]; max?: number } & Behind) {
  const [active, setActive] = useState(0)
  const max = fixedMax ?? Math.max(1, ...rows.flatMap((r) => [r.value, r.mark ?? 0]))
  return (
    <Chart title={title} behind={behind} at={rows[active]?.key} step={steps(active, rows.length, setActive)} readout={rows[active]?.text ?? ''} table={<TableView head={head} rows={rows.map((r) => [r.label, r.text])} />}>
      {(big) => <ul className="rows">
        {rows.map((r, i) => (
          <li key={r.key} className={i === active ? 'active' : undefined} aria-label={r.text} {...pickers(big, () => setActive(i))}>
            <span className="row-label">{r.label}</span>
            <span className="row-track">
              <span className="row-fill" style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} />
              {r.mark !== undefined && <span className="row-mark" title={r.markName} style={{ left: `${Math.min(100, (r.mark / max) * 100)}%` }} />}
            </span>
            <span className={r.flag ? 'row-flag over' : 'row-flag'}>{r.flag ?? ''}</span>
          </li>
        ))}
      </ul>}
    </Chart>
  )
}

/** A line over time with a crosshair readout. First and last values are named. */
export function LineChart({ title, points, head, ...behind }: { title: string; points: { key: string; label: string; value: number; text: string }[]; head: [string, string] } & Behind) {
  const [active, setActive] = useState(points.length - 1)
  if (points.length < 2)
    return (
      <Chart title={title} readout={points[0]?.text ?? 'Not enough data yet.'} table={null}>
        {() => <p className="muted">Log at least two days to see a line.</p>}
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
    <Chart title={title} behind={behind} at={points[active].key} step={steps(active, points.length, setActive)} readout={points[active].text} table={<TableView head={head} rows={points.map((p) => [p.label, p.text.split(': ')[1] ?? p.text])} />}>
      {(big) => <><div
        className="line"
        role="img"
        aria-label={`${points[0].text}; ${points[points.length - 1].text}`}
        onMouseMove={big ? undefined : (e) => pick(e.clientX, e.currentTarget)}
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
      </div></>}
    </Chart>
  )
}
